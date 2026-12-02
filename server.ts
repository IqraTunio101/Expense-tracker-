import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  hashPassword,
  hashResetCode,
  requireAuth,
  sanitizeUser,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
} from './server/auth';
import { getDb, mutateDb, newId } from './server/store';
import {
  parseVoiceTransaction,
  runFinancialAssistant,
  scanReceiptImage,
  suggestExpenseCategory,
} from './server/ai';
import {
  AppNotification,
  Budget,
  CurrencyCode,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  RecurringRule,
  SavingsContribution,
  SavingsGoal,
  SUPPORTED_CURRENCIES,
  Transaction,
} from './src/types';
import { calculateBudgetStatus, getActiveTransactions } from './src/utils/finance';
import { formatMoney, roundMoney } from './src/utils/currencies';

const PORT = 3000;

async function checkAndCreateBudgetAlerts(userId: string, category: string): Promise<void> {
  const db = getDb();
  const settings = db.userSettings.find((s) => s.userId === userId);
  if (settings && !settings.notificationPreferences.budgetAlerts) return;

  const user = db.users.find((u) => u.id === userId);
  const currency = user?.currency || 'PKR';
  const userTxs = getActiveTransactions(db.transactions.filter((t) => t.userId === userId));
  const matchingBudgets = db.budgets.filter(
    (b) => b.userId === userId && (b.category === category || b.category === 'Overall')
  );

  for (const budget of matchingBudgets) {
    const status = calculateBudgetStatus(budget, userTxs, currency);
    if (status.utilization < 80) continue;

    const thresholdTag = status.utilization >= 100 ? '100%' : '80%';
    const title =
      status.utilization >= 100
        ? `Budget Exceeded: ${budget.category}`
        : `Budget Alert: ${budget.category} at ${status.utilization.toFixed(0)}%`;

    const existingRecent = db.notifications.find(
      (n) =>
        n.userId === userId &&
        n.notificationType === 'budget_alert' &&
        n.title === title &&
        n.createdAt.slice(0, 10) === new Date().toISOString().slice(0, 10)
    );
    if (existingRecent) continue;

    const message =
      status.utilization >= 100
        ? `You have spent ${formatMoney(status.spent, currency)} of your ${formatMoney(status.budgetAmount, currency)} ${budget.period} ${budget.category} budget (${thresholdTag}+ used).`
        : `You have used ${status.utilization.toFixed(1)}% (${formatMoney(status.spent, currency)}) of your ${formatMoney(status.budgetAmount, currency)} ${budget.period} ${budget.category} budget.`;

    await mutateDb((draft) => {
      draft.notifications.unshift({
        id: newId('notif'),
        userId,
        title,
        message,
        notificationType: 'budget_alert',
        isRead: false,
        createdAt: new Date().toISOString(),
      });
    });
  }
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  // ==================== AUTH ROUTES ====================

  app.post('/api/auth/signup', async (req: Request, res: Response) => {
    try {
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const currency: CurrencyCode = SUPPORTED_CURRENCIES.includes(req.body?.currency)
        ? req.body.currency
        : 'PKR';
      const openingBalance = roundMoney(Number(req.body?.openingBalance || 0));

      if (!name || name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }

      const db = getDb();
      if (db.users.some((u) => u.email === email)) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const userId = newId('usr');
      const now = new Date().toISOString();
      const newUser = {
        id: userId,
        name,
        email,
        passwordHash: hashPassword(password),
        profileImage: '/src/assets/images/avatar_default_user_1796235593794.jpg',
        currency,
        openingBalance: Number.isFinite(openingBalance) ? openingBalance : 0,
        createdAt: now,
      };

      await mutateDb((draft) => {
        draft.users.push(newUser);
        draft.userSettings.push({
          id: newId('set'),
          userId,
          theme: 'light',
          currency,
          language: 'en',
          notificationPreferences: {
            budgetAlerts: true,
            billReminders: true,
            goalReminders: true,
            recurringReminders: true,
            monthlySummary: true,
          },
        });
        draft.notifications.push({
          id: newId('notif'),
          userId,
          title: 'Welcome to PennyWise AI',
          message: 'Your personal finance workspace is ready. Log your first income or expense, or create a monthly budget.',
          notificationType: 'monthly_summary',
          isRead: false,
          createdAt: now,
        });
      });

      const token = signSessionToken(userId);
      setSessionCookie(res, token);
      const settings = getDb().userSettings.find((s) => s.userId === userId);
      res.status(201).json({ user: sanitizeUser(newUser), settings, token });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Signup failed' });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      const db = getDb();
      const user = db.users.find((u) => u.email === email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = signSessionToken(user.id);
      setSessionCookie(res, token);
      const settings = db.userSettings.find((s) => s.userId === user.id);
      res.json({ user: sanitizeUser(user), settings, token });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed' });
    }
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const db = getDb();
    const settings = db.userSettings.find((s) => s.userId === user.id);
    res.json({ user: sanitizeUser(user), settings });
  });

  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const db = getDb();
      const user = db.users.find((u) => u.email === email);

      if (!user) {
        // Avoid user enumeration while letting user proceed cleanly
        res.json({
          ok: true,
          message: 'If an account matches this email, a reset verification code has been generated.',
        });
        return;
      }

      const code = String(crypto.randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      await mutateDb((draft) => {
        const target = draft.users.find((u) => u.id === user.id);
        if (target) {
          target.resetCodeHash = hashResetCode(code);
          target.resetCodeExpiresAt = expiresAt;
        }
      });

      // Since no external SMTP server is attached in this sandbox, return previewCode for interactive testing
      res.json({
        ok: true,
        message: 'A 6-digit password reset code has been issued (valid for 15 minutes).',
        previewResetCode: code,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not initiate reset' });
    }
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const code = String(req.body?.code || '').trim();
      const newPassword = String(req.body?.newPassword || '');

      if (newPassword.length < 6 || newPassword.length > 128) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }

      const db = getDb();
      const user = db.users.find((u) => u.email === email);
      if (
        !user ||
        !user.resetCodeHash ||
        !user.resetCodeExpiresAt ||
        new Date(user.resetCodeExpiresAt).getTime() < Date.now() ||
        user.resetCodeHash !== hashResetCode(code)
      ) {
        res.status(400).json({ error: 'Invalid or expired reset verification code.' });
        return;
      }

      await mutateDb((draft) => {
        const target = draft.users.find((u) => u.id === user.id);
        if (target) {
          target.passwordHash = hashPassword(newPassword);
          target.resetCodeHash = null;
          target.resetCodeExpiresAt = null;
        }
      });

      res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Password reset failed' });
    }
  });

  app.patch('/api/auth/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const name = req.body?.name !== undefined ? String(req.body.name).trim() : user.name;
      const currency: CurrencyCode = SUPPORTED_CURRENCIES.includes(req.body?.currency)
        ? req.body.currency
        : user.currency;
      const openingBalance =
        req.body?.openingBalance !== undefined
          ? roundMoney(Number(req.body.openingBalance))
          : user.openingBalance;
      let profileImage = user.profileImage;
      if (typeof req.body?.profileImage === 'string') {
        const img = req.body.profileImage.trim();
        if (
          img.startsWith('/src/assets/images/') ||
          /^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/.test(img)
        ) {
          if (img.length <= 3_000_000) {
            profileImage = img;
          }
        }
      }

      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
        return;
      }

      let updatedUser = user;
      await mutateDb((draft) => {
        const target = draft.users.find((u) => u.id === user.id);
        if (target) {
          target.name = name;
          target.currency = currency;
          target.openingBalance = Number.isFinite(openingBalance) ? openingBalance : 0;
          target.profileImage = profileImage;
          updatedUser = target;
        }
        const settings = draft.userSettings.find((s) => s.userId === user.id);
        if (settings) {
          settings.currency = currency;
        }
      });

      res.json({ user: sanitizeUser(updatedUser) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Profile update failed' });
    }
  });

  app.get('/api/auth/export', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const db = getDb();
    res.json({
      exportedAt: new Date().toISOString(),
      user: sanitizeUser(req.user!),
      settings: db.userSettings.find((s) => s.userId === uid) || null,
      transactions: db.transactions.filter((t) => t.userId === uid && !t.deletedAt),
      budgets: db.budgets.filter((b) => b.userId === uid),
      savingsGoals: db.savingsGoals.filter((g) => g.userId === uid),
      savingsContributions: db.savingsContributions.filter((c) => c.userId === uid),
      recurringRules: db.recurringRules.filter((r) => r.userId === uid),
    });
  });

  app.delete('/api/auth/account', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    await mutateDb((draft) => {
      draft.users = draft.users.filter((u) => u.id !== uid);
      draft.transactions = draft.transactions.filter((t) => t.userId !== uid);
      draft.budgets = draft.budgets.filter((b) => b.userId !== uid);
      draft.savingsGoals = draft.savingsGoals.filter((g) => g.userId !== uid);
      draft.savingsContributions = draft.savingsContributions.filter((c) => c.userId !== uid);
      draft.notifications = draft.notifications.filter((n) => n.userId !== uid);
      draft.userSettings = draft.userSettings.filter((s) => s.userId !== uid);
      draft.recurringRules = draft.recurringRules.filter((r) => r.userId !== uid);
    });
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // ==================== SETTINGS ROUTES ====================

  app.get('/api/settings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const settings = db.userSettings.find((s) => s.userId === req.user!.id);
    res.json({ settings });
  });

  app.patch('/api/settings', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    let updated = null;
    await mutateDb((draft) => {
      let s = draft.userSettings.find((item) => item.userId === uid);
      if (!s) {
        s = {
          id: newId('set'),
          userId: uid,
          theme: 'light',
          currency: req.user!.currency || 'PKR',
          language: 'en',
          notificationPreferences: {
            budgetAlerts: true,
            billReminders: true,
            goalReminders: true,
            recurringReminders: true,
            monthlySummary: true,
          },
        };
        draft.userSettings.push(s);
      }
      if (req.body?.theme === 'light' || req.body?.theme === 'dark') {
        s.theme = req.body.theme;
      }
      if (SUPPORTED_CURRENCIES.includes(req.body?.currency)) {
        s.currency = req.body.currency;
        const u = draft.users.find((item) => item.id === uid);
        if (u) u.currency = req.body.currency;
      }
      if (typeof req.body?.language === 'string' && req.body.language.length <= 16) {
        s.language = req.body.language;
      }
      if (req.body?.notificationPreferences && typeof req.body.notificationPreferences === 'object') {
        const np = req.body.notificationPreferences;
        s.notificationPreferences = {
          budgetAlerts: Boolean(np.budgetAlerts ?? s.notificationPreferences.budgetAlerts),
          billReminders: Boolean(np.billReminders ?? s.notificationPreferences.billReminders),
          goalReminders: Boolean(np.goalReminders ?? s.notificationPreferences.goalReminders),
          recurringReminders: Boolean(np.recurringReminders ?? s.notificationPreferences.recurringReminders),
          monthlySummary: Boolean(np.monthlySummary ?? s.notificationPreferences.monthlySummary),
        };
      }
      updated = s;
    });
    res.json({ settings: updated });
  });

  // ==================== TRANSACTIONS ROUTES ====================

  app.get('/api/transactions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const list = getActiveTransactions(getDb().transactions.filter((t) => t.userId === uid)).sort(
      (a, b) => `${b.transactionDate}T${b.transactionTime}`.localeCompare(`${a.transactionDate}T${a.transactionTime}`)
    );
    res.json({ transactions: list });
  });

  app.post('/api/transactions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.user!.id;
      const type = req.body?.type === 'income' ? 'income' : 'expense';
      const title = String(req.body?.title || '').trim();
      const amount = roundMoney(Number(req.body?.amount));
      const currency: CurrencyCode = SUPPORTED_CURRENCIES.includes(req.body?.currency)
        ? req.body.currency
        : req.user!.currency || 'PKR';
      const validCats = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      const category = validCats.includes(req.body?.category) ? req.body.category : 'Other';
      const paymentMethod = PAYMENT_METHODS.includes(req.body?.paymentMethod)
        ? req.body.paymentMethod
        : 'Cash';
      const description = String(req.body?.description || '').trim().slice(0, 500);
      const transactionDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.transactionDate || ''))
        ? String(req.body.transactionDate)
        : new Date().toISOString().slice(0, 10);
      const transactionTime = /^\d{2}:\d{2}$/.test(String(req.body?.transactionTime || ''))
        ? String(req.body.transactionTime)
        : new Date().toTimeString().slice(0, 5);
      const receiptUrl =
        typeof req.body?.receiptUrl === 'string' &&
        /^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/.test(req.body.receiptUrl) &&
        req.body.receiptUrl.length <= 3_000_000
          ? req.body.receiptUrl
          : null;

      if (!title || title.length > 120) {
        res.status(400).json({ error: 'Transaction title is required (max 120 chars).' });
        return;
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ error: 'Amount must be greater than zero.' });
        return;
      }

      const now = new Date().toISOString();
      const tx: Transaction = {
        id: newId('tx'),
        userId: uid,
        title,
        amount,
        currency,
        type,
        category,
        paymentMethod,
        description,
        transactionDate,
        transactionTime,
        receiptUrl,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      await mutateDb((draft) => {
        draft.transactions.push(tx);
      });

      if (type === 'expense') {
        await checkAndCreateBudgetAlerts(uid, category);
      }

      res.status(201).json({ transaction: tx });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create transaction' });
    }
  });

  app.patch('/api/transactions/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.user!.id;
      const { id } = req.params;
      const existing = getDb().transactions.find((t) => t.id === id && t.userId === uid && !t.deletedAt);
      if (!existing) {
        res.status(404).json({ error: 'Transaction not found.' });
        return;
      }

      const nextType = req.body?.type === 'income' || req.body?.type === 'expense' ? req.body.type : existing.type;
      const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
      const amount = req.body?.amount !== undefined ? roundMoney(Number(req.body.amount)) : existing.amount;
      const currency: CurrencyCode = SUPPORTED_CURRENCIES.includes(req.body?.currency)
        ? req.body.currency
        : existing.currency;
      const validCats = nextType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      const category = validCats.includes(req.body?.category) ? req.body.category : existing.category;
      const paymentMethod = PAYMENT_METHODS.includes(req.body?.paymentMethod)
        ? req.body.paymentMethod
        : existing.paymentMethod;
      const description =
        req.body?.description !== undefined ? String(req.body.description).trim().slice(0, 500) : existing.description;
      const transactionDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.transactionDate || ''))
        ? String(req.body.transactionDate)
        : existing.transactionDate;
      const transactionTime = /^\d{2}:\d{2}$/.test(String(req.body?.transactionTime || ''))
        ? String(req.body.transactionTime)
        : existing.transactionTime;

      if (!title || title.length > 120 || !Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ error: 'Valid title and positive amount are required.' });
        return;
      }

      let updatedTx = existing;
      await mutateDb((draft) => {
        const target = draft.transactions.find((t) => t.id === id && t.userId === uid);
        if (target) {
          target.type = nextType;
          target.title = title;
          target.amount = amount;
          target.currency = currency;
          target.category = validCats.includes(category) ? category : 'Other';
          target.paymentMethod = paymentMethod;
          target.description = description;
          target.transactionDate = transactionDate;
          target.transactionTime = transactionTime;
          target.updatedAt = new Date().toISOString();
          updatedTx = target;
        }
      });

      if (updatedTx.type === 'expense') {
        await checkAndCreateBudgetAlerts(uid, updatedTx.category);
      }

      res.json({ transaction: updatedTx });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Update failed' });
    }
  });

  app.delete('/api/transactions/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const { id } = req.params;
    const existing = getDb().transactions.find((t) => t.id === id && t.userId === uid && !t.deletedAt);
    if (!existing) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    await mutateDb((draft) => {
      const target = draft.transactions.find((t) => t.id === id && t.userId === uid);
      if (target) {
        target.deletedAt = new Date().toISOString();
      }
    });
    res.json({ ok: true });
  });

  // ==================== BUDGETS ROUTES ====================

  app.get('/api/budgets', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const list = getDb().budgets.filter((b) => b.userId === req.user!.id);
    res.json({ budgets: list });
  });

  app.post('/api/budgets', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const category =
      req.body?.category === 'Overall' || EXPENSE_CATEGORIES.includes(req.body?.category)
        ? req.body.category
        : null;
    const amount = roundMoney(Number(req.body?.amount));
    const period = req.body?.period === 'weekly' ? 'weekly' : 'monthly';
    const currency: CurrencyCode = SUPPORTED_CURRENCIES.includes(req.body?.currency)
      ? req.body.currency
      : req.user!.currency || 'PKR';

    const now = new Date();
    const defaultStart =
      period === 'monthly'
        ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
        : new Date(now.getTime() - now.getDay() * 86400000).toISOString().slice(0, 10);
    const defaultEnd =
      period === 'monthly'
        ? new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10)
        : new Date(new Date(defaultStart).getTime() + 6 * 86400000).toISOString().slice(0, 10);

    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.startDate || ''))
      ? String(req.body.startDate)
      : defaultStart;
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.endDate || ''))
      ? String(req.body.endDate)
      : defaultEnd;

    if (!category) {
      res.status(400).json({ error: 'Valid budget category is required.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Budget amount must be greater than zero.' });
      return;
    }

    const budget: Budget = {
      id: newId('bdg'),
      userId: uid,
      category,
      amount,
      currency,
      period,
      startDate,
      endDate,
      createdAt: new Date().toISOString(),
    };

    await mutateDb((draft) => {
      draft.budgets.push(budget);
    });

    await checkAndCreateBudgetAlerts(uid, category);
    res.status(201).json({ budget });
  });

  app.patch('/api/budgets/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const { id } = req.params;
    const existing = getDb().budgets.find((b) => b.id === id && b.userId === uid);
    if (!existing) {
      res.status(404).json({ error: 'Budget not found.' });
      return;
    }
    const amount = req.body?.amount !== undefined ? roundMoney(Number(req.body.amount)) : existing.amount;
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Budget amount must be positive.' });
      return;
    }
    let updated = existing;
    await mutateDb((draft) => {
      const target = draft.budgets.find((b) => b.id === id && b.userId === uid);
      if (target) {
        target.amount = amount;
        if (req.body?.period === 'weekly' || req.body?.period === 'monthly') target.period = req.body.period;
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.startDate || ''))) target.startDate = req.body.startDate;
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.endDate || ''))) target.endDate = req.body.endDate;
        updated = target;
      }
    });
    res.json({ budget: updated });
  });

  app.delete('/api/budgets/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const { id } = req.params;
    await mutateDb((draft) => {
      draft.budgets = draft.budgets.filter((b) => !(b.id === id && b.userId === uid));
    });
    res.json({ ok: true });
  });

  // ==================== SAVINGS GOALS ROUTES ====================

  app.get('/api/goals', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const db = getDb();
    res.json({
      goals: db.savingsGoals.filter((g) => g.userId === uid),
      contributions: db.savingsContributions
        .filter((c) => c.userId === uid)
        .sort((a, b) => b.contributionDate.localeCompare(a.contributionDate)),
    });
  });

  app.post('/api/goals', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const goalName = String(req.body?.goalName || '').trim();
    const targetAmount = roundMoney(Number(req.body?.targetAmount));
    const savedAmount = roundMoney(Math.max(0, Number(req.body?.savedAmount || 0)));
    const currency: CurrencyCode = SUPPORTED_CURRENCIES.includes(req.body?.currency)
      ? req.body.currency
      : req.user!.currency || 'PKR';
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.targetDate || ''))
      ? String(req.body.targetDate)
      : new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);

    if (!goalName || goalName.length > 100) {
      res.status(400).json({ error: 'Goal name is required (max 100 chars).' });
      return;
    }
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      res.status(400).json({ error: 'Target amount must be greater than zero.' });
      return;
    }

    const goal: SavingsGoal = {
      id: newId('gol'),
      userId: uid,
      goalName,
      targetAmount,
      savedAmount,
      currency,
      targetDate,
      status: savedAmount >= targetAmount ? 'completed' : 'active',
      createdAt: new Date().toISOString(),
    };

    await mutateDb((draft) => {
      draft.savingsGoals.push(goal);
      if (savedAmount > 0) {
        draft.savingsContributions.push({
          id: newId('cnt'),
          userId: uid,
          goalId: goal.id,
          amount: savedAmount,
          currency,
          contributionDate: new Date().toISOString().slice(0, 10),
          note: 'Initial goal deposit',
          createdAt: new Date().toISOString(),
        });
      }
    });

    res.status(201).json({ goal });
  });

  app.post('/api/goals/:id/contribute', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const { id } = req.params;
    const amount = roundMoney(Number(req.body?.amount));
    const note = String(req.body?.note || '').trim().slice(0, 200);
    const contributionDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.contributionDate || ''))
      ? String(req.body.contributionDate)
      : new Date().toISOString().slice(0, 10);

    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Contribution amount must be positive.' });
      return;
    }

    const goal = getDb().savingsGoals.find((g) => g.id === id && g.userId === uid);
    if (!goal) {
      res.status(404).json({ error: 'Savings goal not found.' });
      return;
    }

    let updatedGoal = goal;
    let contribution: SavingsContribution | null = null;
    await mutateDb((draft) => {
      const target = draft.savingsGoals.find((g) => g.id === id && g.userId === uid);
      if (!target) return;
      target.savedAmount = roundMoney(target.savedAmount + amount);
      if (target.savedAmount >= target.targetAmount) {
        target.status = 'completed';
      }
      updatedGoal = target;

      contribution = {
        id: newId('cnt'),
        userId: uid,
        goalId: id,
        amount,
        currency: target.currency,
        contributionDate,
        note: note || 'Savings deposit',
        createdAt: new Date().toISOString(),
      };
      draft.savingsContributions.push(contribution);

      if (target.status === 'completed') {
        draft.notifications.unshift({
          id: newId('notif'),
          userId: uid,
          title: `Goal Reached: ${target.goalName}`,
          message: `Congratulations! You reached your ${formatMoney(target.targetAmount, target.currency)} target for ${target.goalName}.`,
          notificationType: 'goal_reminder',
          isRead: false,
          createdAt: new Date().toISOString(),
        });
      }
    });

    res.json({ goal: updatedGoal, contribution });
  });

  app.delete('/api/goals/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const { id } = req.params;
    await mutateDb((draft) => {
      draft.savingsGoals = draft.savingsGoals.filter((g) => !(g.id === id && g.userId === uid));
      draft.savingsContributions = draft.savingsContributions.filter((c) => !(c.goalId === id && c.userId === uid));
    });
    res.json({ ok: true });
  });

  // ==================== RECURRING RULES ROUTES ====================

  app.get('/api/recurring', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ recurringRules: getDb().recurringRules.filter((r) => r.userId === req.user!.id) });
  });

  app.post('/api/recurring', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const type = req.body?.type === 'income' ? 'income' : 'expense';
    const title = String(req.body?.title || '').trim();
    const amount = roundMoney(Number(req.body?.amount));
    const currency: CurrencyCode = SUPPORTED_CURRENCIES.includes(req.body?.currency)
      ? req.body.currency
      : req.user!.currency || 'PKR';
    const validCats = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const category = validCats.includes(req.body?.category) ? req.body.category : 'Bills';
    const paymentMethod = PAYMENT_METHODS.includes(req.body?.paymentMethod)
      ? req.body.paymentMethod
      : 'Bank';
    const interval = req.body?.interval === 'weekly' ? 'weekly' : 'monthly';
    const nextDueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.nextDueDate || ''))
      ? String(req.body.nextDueDate)
      : new Date().toISOString().slice(0, 10);

    if (!title || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Title and positive amount are required.' });
      return;
    }

    const rule: RecurringRule = {
      id: newId('rec'),
      userId: uid,
      title,
      amount,
      currency,
      type,
      category,
      paymentMethod,
      description: String(req.body?.description || '').trim().slice(0, 300),
      interval,
      nextDueDate,
      active: true,
      createdAt: new Date().toISOString(),
    };

    await mutateDb((draft) => {
      draft.recurringRules.push(rule);
    });
    res.status(201).json({ recurringRule: rule });
  });

  app.post('/api/recurring/:id/record', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const { id } = req.params;
    const rule = getDb().recurringRules.find((r) => r.id === id && r.userId === uid);
    if (!rule) {
      res.status(404).json({ error: 'Recurring rule not found.' });
      return;
    }

    const now = new Date().toISOString();
    const tx: Transaction = {
      id: newId('tx'),
      userId: uid,
      title: rule.title,
      amount: rule.amount,
      currency: rule.currency,
      type: rule.type,
      category: rule.category,
      paymentMethod: rule.paymentMethod,
      description: rule.description || `Recurring ${rule.interval} entry`,
      transactionDate: new Date().toISOString().slice(0, 10),
      transactionTime: new Date().toTimeString().slice(0, 5),
      receiptUrl: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const currentDue = new Date(`${rule.nextDueDate}T00:00:00`);
    if (rule.interval === 'weekly') {
      currentDue.setDate(currentDue.getDate() + 7);
    } else {
      currentDue.setMonth(currentDue.getMonth() + 1);
    }
    const nextDateStr = currentDue.toISOString().slice(0, 10);

    let updatedRule = rule;
    await mutateDb((draft) => {
      draft.transactions.push(tx);
      const target = draft.recurringRules.find((r) => r.id === id && r.userId === uid);
      if (target) {
        target.nextDueDate = nextDateStr;
        updatedRule = target;
      }
    });

    if (tx.type === 'expense') {
      await checkAndCreateBudgetAlerts(uid, tx.category);
    }

    res.json({ transaction: tx, recurringRule: updatedRule });
  });

  app.delete('/api/recurring/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const { id } = req.params;
    await mutateDb((draft) => {
      draft.recurringRules = draft.recurringRules.filter((r) => !(r.id === id && r.userId === uid));
    });
    res.json({ ok: true });
  });

  // ==================== NOTIFICATIONS ROUTES ====================

  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const list = getDb()
      .notifications.filter((n) => n.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ notifications: list });
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const { id } = req.params;
    await mutateDb((draft) => {
      const target = draft.notifications.find((n) => n.id === id && n.userId === uid);
      if (target) target.isRead = true;
    });
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    await mutateDb((draft) => {
      for (const n of draft.notifications) {
        if (n.userId === uid) n.isRead = true;
      }
    });
    res.json({ ok: true });
  });

  app.post('/api/notifications/scan', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const db = getDb();
    const settings = db.userSettings.find((s) => s.userId === uid);
    const prefs = settings?.notificationPreferences || {
      budgetAlerts: true,
      billReminders: true,
      goalReminders: true,
      recurringReminders: true,
      monthlySummary: true,
    };
    const currency = req.user!.currency || 'PKR';
    const today = new Date().toISOString().slice(0, 10);
    const soon = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const created: AppNotification[] = [];

    if (prefs.recurringReminders || prefs.billReminders) {
      const dueRules = db.recurringRules.filter(
        (r) => r.userId === uid && r.active && r.nextDueDate <= soon
      );
      for (const r of dueRules) {
        const title = `Upcoming ${r.category === 'Bills' ? 'Bill' : 'Recurring'}: ${r.title}`;
        const existsToday = db.notifications.some(
          (n) => n.userId === uid && n.title === title && n.createdAt.slice(0, 10) === today
        );
        if (!existsToday) {
          created.push({
            id: newId('notif'),
            userId: uid,
            title,
            message: `${r.title} (${formatMoney(r.amount, r.currency)}) is scheduled for ${r.nextDueDate}.`,
            notificationType: r.category === 'Bills' ? 'bill_reminder' : 'recurring_reminder',
            isRead: false,
            createdAt: new Date().toISOString(),
          });
        }
      }
    }

    if (prefs.goalReminders) {
      const activeGoals = db.savingsGoals.filter(
        (g) => g.userId === uid && g.status === 'active' && g.targetDate <= soon
      );
      for (const g of activeGoals) {
        const title = `Goal Deadline Approaching: ${g.goalName}`;
        const existsToday = db.notifications.some(
          (n) => n.userId === uid && n.title === title && n.createdAt.slice(0, 10) === today
        );
        if (!existsToday) {
          const remaining = Math.max(0, g.targetAmount - g.savedAmount);
          created.push({
            id: newId('notif'),
            userId: uid,
            title,
            message: `${formatMoney(remaining, g.currency)} remaining to hit your target by ${g.targetDate}.`,
            notificationType: 'goal_reminder',
            isRead: false,
            createdAt: new Date().toISOString(),
          });
        }
      }
    }

    if (prefs.monthlySummary) {
      const monthLabel = today.slice(0, 7);
      const txs = getActiveTransactions(db.transactions.filter((t) => t.userId === uid));
      const monthTxs = txs.filter((t) => t.transactionDate.startsWith(monthLabel));
      const inc = monthTxs
        .filter((t) => t.type === 'income')
        .reduce((acc, t) => acc + convertMonthAmt(t.amount, t.currency, currency), 0);
      const exp = monthTxs
        .filter((t) => t.type === 'expense')
        .reduce((acc, t) => acc + convertMonthAmt(t.amount, t.currency, currency), 0);
      const title = `Monthly Summary (${monthLabel})`;
      const existsToday = db.notifications.some(
        (n) => n.userId === uid && n.title === title && n.createdAt.slice(0, 10) === today
      );
      if (!existsToday && monthTxs.length > 0) {
        created.push({
          id: newId('notif'),
          userId: uid,
          title,
          message: `This month: Income ${formatMoney(inc, currency)}, Expenses ${formatMoney(exp, currency)}, Net Savings ${formatMoney(inc - exp, currency)}.`,
          notificationType: 'monthly_summary',
          isRead: false,
          createdAt: new Date().toISOString(),
        });
      }
    }

    if (created.length > 0) {
      await mutateDb((draft) => {
        draft.notifications.unshift(...created);
      });
    }

    res.json({ createdCount: created.length });
  });

  // ==================== AI ROUTES (GEMINI SERVER-SIDE) ====================

  app.post('/api/ai/assistant', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const question = String(req.body?.question || '').trim();
      const history = Array.isArray(req.body?.history) ? req.body.history : [];
      if (!question || question.length > 1500) {
        res.status(400).json({ error: 'Please enter a financial question (max 1500 chars).' });
        return;
      }
      const reply = await runFinancialAssistant(req.user!, getDb(), question, history);
      res.json({ reply });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI assistant error';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/categorize', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const title = String(req.body?.title || '').trim();
      const description = String(req.body?.description || '').trim();
      const type = req.body?.type === 'income' ? 'income' : 'expense';
      if (!title && !description) {
        res.status(400).json({ error: 'Title or description is required for categorization.' });
        return;
      }
      const result = await suggestExpenseCategory(title, description, type);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Categorization error' });
    }
  });

  app.post('/api/ai/scan-receipt', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const imageBase64 = String(req.body?.imageBase64 || '');
      const mimeType = String(req.body?.mimeType || 'image/jpeg');
      if (!imageBase64 || !/^image\/(jpeg|jpg|png|webp)$/.test(mimeType)) {
        res.status(400).json({ error: 'Valid receipt image (JPEG, PNG, or WebP) is required.' });
        return;
      }
      const result = await scanReceiptImage(imageBase64, mimeType, req.user!.currency || 'PKR');
      res.json({ result });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Receipt scan failed' });
    }
  });

  app.post('/api/ai/parse-voice', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript : undefined;
      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : undefined;
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined;
      const result = await parseVoiceTransaction({ transcript, audioBase64, mimeType });
      res.json({ result });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Voice parsing failed' });
    }
  });

  // ==================== VITE / STATIC SERVING ====================

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PennyWise AI server listening on http://0.0.0.0:${PORT}`);
  });
}

function convertMonthAmt(amount: number, from: CurrencyCode, to: CurrencyCode): number {
  if (from === to) return amount;
  const rates: Record<CurrencyCode, number> = {
    PKR: 1,
    USD: 278.5,
    EUR: 302.0,
    GBP: 353.0,
    AED: 75.8,
    SAR: 74.2,
  };
  return roundMoney((amount * (rates[from] ?? 1)) / (rates[to] ?? 1));
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
