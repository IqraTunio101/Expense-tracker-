import {
  AppNotification,
  Budget,
  CurrencyCode,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  INCOME_CATEGORIES,
  NotificationPreferences,
  PAYMENT_METHODS,
  PaymentMethod,
  ReceiptScanResult,
  RecurringRule,
  SavingsContribution,
  SavingsGoal,
  SUPPORTED_CURRENCIES,
  ThemeMode,
  Transaction,
  UserProfile,
  UserSettings,
  VoiceParseResult,
} from '../types';
import { convertCurrency, formatMoney, roundMoney } from '../utils/currencies';
import {
  calculateBudgetStatus,
  calculateFinancialSummary,
  getActiveTransactions,
} from '../utils/finance';
import defaultAvatarImg from '../assets/images/avatar_default_user_1796235593794.jpg';

let inMemoryToken: string | null = null;
let backendMode: 'unknown' | 'server' | 'static' = 'unknown';

export function setInMemoryToken(token: string | null) {
  inMemoryToken = token;
}

function normalizeAssetPath(imgPath: string): string {
  if (!imgPath) return defaultAvatarImg;
  if (imgPath.startsWith('/src/assets/')) {
    const base = import.meta.env.BASE_URL || '/';
    return `${base}${imgPath.slice(1)}`;
  }
  return imgPath;
}

function normalizeUser(user: UserProfile): UserProfile {
  return {
    ...user,
    profileImage: normalizeAssetPath(user.profileImage),
  };
}

// ==================== STATIC HOSTING FALLBACK ENGINE (GitHub Pages) ====================

const STATIC_DB_KEY = 'pennywise_static_store_v1';
const STATIC_SESSION_KEY = 'pennywise_static_session_v1';

interface StaticStoredUser extends UserProfile {
  passwordHash: string;
  resetCodeHash?: string | null;
  resetCodeExpiresAt?: string | null;
}

interface StaticDb {
  users: StaticStoredUser[];
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  savingsContributions: SavingsContribution[];
  notifications: AppNotification[];
  userSettings: UserSettings[];
  recurringRules: RecurringRule[];
}

function readStaticDb(): StaticDb {
  try {
    const raw = localStorage.getItem(STATIC_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StaticDb>;
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
        savingsGoals: Array.isArray(parsed.savingsGoals) ? parsed.savingsGoals : [],
        savingsContributions: Array.isArray(parsed.savingsContributions)
          ? parsed.savingsContributions
          : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        userSettings: Array.isArray(parsed.userSettings) ? parsed.userSettings : [],
        recurringRules: Array.isArray(parsed.recurringRules) ? parsed.recurringRules : [],
      };
    }
  } catch {
    // ignore storage parse failure
  }
  return {
    users: [],
    transactions: [],
    budgets: [],
    savingsGoals: [],
    savingsContributions: [],
    notifications: [],
    userSettings: [],
    recurringRules: [],
  };
}

function writeStaticDb(db: StaticDb): void {
  localStorage.setItem(STATIC_DB_KEY, JSON.stringify(db));
}

function genId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPasswordClient(password: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(12));
  const salt = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const hash = await sha256Hex(`${salt}:${password}`);
  return `${salt}:${hash}`;
}

async function verifyPasswordClient(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = await sha256Hex(`${salt}:${password}`);
  return candidate === hash;
}

function getActiveStaticUserId(): string {
  const uid = localStorage.getItem(STATIC_SESSION_KEY);
  if (!uid) throw new Error('Authentication required');
  return uid;
}

function sanitizeStaticUser(u: StaticStoredUser): UserProfile {
  return normalizeUser({
    id: u.id,
    name: u.name,
    email: u.email,
    profileImage: u.profileImage,
    currency: u.currency,
    openingBalance: u.openingBalance,
    createdAt: u.createdAt,
  });
}

function checkStaticBudgetAlerts(db: StaticDb, userId: string, category: string): void {
  const settings = db.userSettings.find((s) => s.userId === userId);
  if (settings && !settings.notificationPreferences.budgetAlerts) return;
  const user = db.users.find((u) => u.id === userId);
  const currency = user?.currency || 'PKR';
  const userTxs = getActiveTransactions(db.transactions.filter((t) => t.userId === userId));
  const matching = db.budgets.filter(
    (b) => b.userId === userId && (b.category === category || b.category === 'Overall')
  );
  const today = new Date().toISOString().slice(0, 10);

  for (const budget of matching) {
    const status = calculateBudgetStatus(budget, userTxs, currency);
    if (status.utilization < 80) continue;
    const title =
      status.utilization >= 100
        ? `Budget Exceeded: ${budget.category}`
        : `Budget Alert: ${budget.category} at ${status.utilization.toFixed(0)}%`;
    const dup = db.notifications.find(
      (n) =>
        n.userId === userId &&
        n.notificationType === 'budget_alert' &&
        n.title === title &&
        n.createdAt.slice(0, 10) === today
    );
    if (dup) continue;
    const msg =
      status.utilization >= 100
        ? `You have spent ${formatMoney(status.spent, currency)} of your ${formatMoney(status.budgetAmount, currency)} ${budget.period} ${budget.category} budget.`
        : `You have used ${status.utilization.toFixed(1)}% (${formatMoney(status.spent, currency)}) of your ${formatMoney(status.budgetAmount, currency)} ${budget.period} ${budget.category} budget.`;
    db.notifications.unshift({
      id: genId('notif'),
      userId,
      title,
      message: msg,
      notificationType: 'budget_alert',
      isRead: false,
      createdAt: new Date().toISOString(),
    });
  }
}

function staticCategorize(
  title: string,
  description: string,
  type: 'expense' | 'income'
): { category: string; confidence: number; reason: string } {
  const text = `${title} ${description}`.toLowerCase();
  if (type === 'income') {
    if (/salary|payroll|paycheck|wage/.test(text))
      return { category: 'Salary', confidence: 0.92, reason: 'Matched salary keywords' };
    if (/freelance|client|upwork|fiverr|contract/.test(text))
      return { category: 'Freelancing', confidence: 0.9, reason: 'Matched freelancing keywords' };
    if (/business|shop|sales|revenue|profit/.test(text))
      return { category: 'Business', confidence: 0.88, reason: 'Matched business keywords' };
    if (/pocket|allowance/.test(text))
      return { category: 'Pocket Money', confidence: 0.88, reason: 'Matched allowance keywords' };
    if (/scholarship|stipend|grant/.test(text))
      return { category: 'Scholarship', confidence: 0.9, reason: 'Matched scholarship keywords' };
    if (/gift|eidi|bonus/.test(text))
      return { category: 'Gifts', confidence: 0.85, reason: 'Matched gift keywords' };
    return { category: 'Other', confidence: 0.7, reason: 'Default income category' };
  }

  const rules: Array<{ cat: ExpenseCategory; re: RegExp }> = [
    { cat: 'Groceries', re: /grocer|supermarket|mart|milk|bread|vegetable|fruit|imtiaz|metro|chase/ },
    { cat: 'Food', re: /food|lunch|dinner|breakfast|coffee|tea|biryani|burger|pizza|restaurant|cafe|snack/ },
    { cat: 'Transportation', re: /uber|careem|indrive|fuel|petrol|diesel|bus|train|metro|rickshaw|taxi|parking/ },
    { cat: 'Rent', re: /rent|lease|landlord|apartment|hostel/ },
    { cat: 'Bills', re: /bill|electric|wapda|lesco|gas|sui|water|internet|wifi|ptcl|nayatel|mobile|recharge/ },
    { cat: 'Education', re: /tuition|fee|university|college|school|book|course|exam|stationery/ },
    { cat: 'Healthcare', re: /doctor|hospital|clinic|medicine|pharmacy|medical|lab|test|dental/ },
    { cat: 'Shopping', re: /cloth|shoe|amazon|daraz|mall|shirt|jacket|phone|laptop|shopping/ },
    { cat: 'Entertainment', re: /movie|cinema|netflix|spotify|game|concert|park/ },
    { cat: 'Personal Care', re: /salon|barber|haircut|skincare|cosmetic|gym/ },
    { cat: 'Travel', re: /flight|ticket|hotel|trip|travel|vacation|airport/ },
  ];
  for (const r of rules) {
    if (r.re.test(text)) {
      return { category: r.cat, confidence: 0.88, reason: `Matched ${r.cat.toLowerCase()} keywords` };
    }
  }
  return { category: 'Other', confidence: 0.65, reason: 'No specific category keyword matched' };
}

function staticAssistantReply(db: StaticDb, user: StaticStoredUser, question: string): string {
  const currency = user.currency || 'PKR';
  const txs = getActiveTransactions(db.transactions.filter((t) => t.userId === user.id));
  const summary = calculateFinancialSummary(txs, user.openingBalance || 0, currency);
  const q = question.toLowerCase();

  if (txs.length === 0) {
    return `You currently have no recorded income or expenses in your ledger (Opening balance: ${formatMoney(
      user.openingBalance || 0,
      currency
    )}). Add your first transactions so I can analyze your real spending patterns and budgets.`;
  }

  const catTotals = new Map<string, number>();
  for (const tx of txs) {
    if (tx.type !== 'expense') continue;
    const amt = convertCurrency(tx.amount, tx.currency, currency);
    catTotals.set(tx.category, roundMoney((catTotals.get(tx.category) || 0) + amt));
  }
  const sortedCats = Array.from(catTotals.entries()).sort((a, b) => b[1] - a[1]);
  const topCat = sortedCats[0];

  if (/most|highest|where did i spend|category/.test(q)) {
    if (!topCat) return 'You have not recorded any expense transactions yet.';
    const share =
      summary.totalExpenses > 0 ? ((topCat[1] / summary.totalExpenses) * 100).toFixed(1) : '0';
    const breakdown = sortedCats
      .slice(0, 5)
      .map(([c, v]) => `• ${c}: ${formatMoney(v, currency)}`)
      .join('\n');
    return `Your highest expense category is **${topCat[0]}** at **${formatMoney(
      topCat[1],
      currency
    )}** (${share}% of your ${formatMoney(summary.totalExpenses, currency)} total expenses).\n\nTop categories:\n${breakdown}`;
  }

  if (/save|savings/.test(q)) {
    return `Your total net savings are **${formatMoney(
      summary.totalSavings,
      currency
    )}** (${summary.savingsPercentage.toFixed(1)}% savings rate), with **${formatMoney(
      summary.monthlySavings,
      currency
    )}** saved this month (${formatMoney(summary.monthlyIncome, currency)} income minus ${formatMoney(
      summary.monthlyExpenses,
      currency
    )} expenses).`;
  }

  if (/compare|last month/.test(q)) {
    const diff = roundMoney(summary.monthlyExpenses - summary.prevMonthExpenses);
    const direction = diff > 0 ? 'more' : diff < 0 ? 'less' : 'the same';
    return `• **This month expenses:** ${formatMoney(summary.monthlyExpenses, currency)}\n• **Last month expenses:** ${formatMoney(
      summary.prevMonthExpenses,
      currency
    )}\n• **Difference:** ${formatMoney(Math.abs(diff), currency)} ${direction} than last month.\n• **This month income:** ${formatMoney(
      summary.monthlyIncome,
      currency
    )} vs. last month ${formatMoney(summary.prevMonthIncome, currency)}.`;
  }

  if (/daily|average/.test(q)) {
    return `Your average daily spending this month is **${formatMoney(
      summary.averageDailySpending,
      currency
    )}**, based on **${formatMoney(summary.monthlyExpenses, currency)}** spent so far this month.`;
  }

  if (/predict|estimate|forecast/.test(q)) {
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const estimatedMonthTotal = roundMoney(summary.averageDailySpending * daysInMonth);
    return `**Estimate (not a guaranteed outcome):** Based on your current month-to-date daily average of ${formatMoney(
      summary.averageDailySpending,
      currency
    )} across ${daysInMonth} days, your estimated monthly expenses are **${formatMoney(
      estimatedMonthTotal,
      currency
    )}**.`;
  }

  if (/budget|suggest|advice|manage/.test(q)) {
    const budgets = db.budgets.filter((b) => b.userId === user.id);
    const lines = budgets.map((b) => {
      const st = calculateBudgetStatus(b, txs, currency);
      return `• ${b.category} (${b.period}): ${formatMoney(st.spent, currency)} / ${formatMoney(
        st.budgetAmount,
        currency
      )} (${st.utilization.toFixed(1)}% used)`;
    });
    const budgetPart =
      lines.length > 0
        ? `Your active budgets:\n${lines.join('\n')}`
        : 'You have no budgets set yet—consider creating monthly caps for your top spending categories.';
    const topTip = topCat
      ? `Focus first on **${topCat[0]}** (${formatMoney(topCat[1], currency)}), your largest expense category.`
      : '';
    return `${budgetPart}\n\n${topTip}\nYour current savings rate is **${summary.savingsPercentage.toFixed(
      1
    )}%**.`.trim();
  }

  return `Here is your live summary in ${currency}:\n• **Total Balance:** ${formatMoney(
    summary.totalBalance,
    currency
  )}\n• **Total Income:** ${formatMoney(summary.totalIncome, currency)}\n• **Total Expenses:** ${formatMoney(
    summary.totalExpenses,
    currency
  )}\n• **Net Savings:** ${formatMoney(summary.totalSavings, currency)} (${summary.savingsPercentage.toFixed(
    1
  )}%)\n• **Top Expense Category:** ${topCat ? `${topCat[0]} (${formatMoney(topCat[1], currency)})` : 'None yet'}`;
}

function staticParseVoice(transcript: string): VoiceParseResult {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();
  const isIncome = /\b(income|earned|received|salary|freelance|bonus|gift|pocket money)\b/.test(
    lower
  );
  const type = isIncome ? 'income' : 'expense';
  const amountMatch = clean.replace(/,/g, '').match(/(\d+(?:\.\d{1,2})?)/);
  const amount = amountMatch ? roundMoney(Number(amountMatch[1])) : 0;

  let txDate = new Date().toISOString().slice(0, 10);
  if (/\byesterday\b/.test(lower)) {
    txDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  }

  let paymentMethod: PaymentMethod = 'Cash';
  for (const pm of PAYMENT_METHODS) {
    if (lower.includes(pm.toLowerCase())) {
      paymentMethod = pm;
      break;
    }
  }

  const catRes = staticCategorize(clean, clean, type);
  return {
    transcript: clean,
    type,
    amount,
    title: clean.slice(0, 60) || (isIncome ? 'Voice Income' : 'Voice Expense'),
    category: catRes.category,
    paymentMethod,
    transactionDate: txDate,
    description: `Voice entry: "${clean}"`,
  };
}

// ==================== SERVER REQUEST WITH AUTO STATIC FALLBACK ====================

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  if (backendMode === 'static') {
    throw new Error('__USE_STATIC__');
  }

  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryToken && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${inMemoryToken}`;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      credentials: 'include',
      headers,
    });
  } catch {
    backendMode = 'static';
    throw new Error('__USE_STATIC__');
  }

  const contentType = res.headers.get('content-type') || '';
  if (res.status === 404 || !contentType.includes('application/json')) {
    backendMode = 'static';
    throw new Error('__USE_STATIC__');
  }

  backendMode = 'server';
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

async function withStaticFallback<T>(
  serverCall: () => Promise<T>,
  staticCall: () => Promise<T> | T
): Promise<T> {
  try {
    return await serverCall();
  } catch (err) {
    if (err instanceof Error && err.message === '__USE_STATIC__') {
      return await staticCall();
    }
    throw err;
  }
}

export const api = {
  auth: {
    me: () =>
      withStaticFallback(
        async () => {
          const res = await request<{ user: UserProfile; settings: UserSettings }>('/api/auth/me');
          return { ...res, user: normalizeUser(res.user) };
        },
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const user = db.users.find((u) => u.id === uid);
          if (!user) throw new Error('User account not found');
          const settings = db.userSettings.find((s) => s.userId === uid)!;
          return { user: sanitizeStaticUser(user), settings };
        }
      ),

    login: (email: string, password: string) =>
      withStaticFallback(
        async () => {
          const res = await request<{ user: UserProfile; settings: UserSettings; token: string }>(
            '/api/auth/login',
            { method: 'POST', body: JSON.stringify({ email, password }) }
          );
          setInMemoryToken(res.token);
          return { ...res, user: normalizeUser(res.user) };
        },
        async () => {
          const normEmail = email.trim().toLowerCase();
          const db = readStaticDb();
          const user = db.users.find((u) => u.email === normEmail);
          if (!user || !(await verifyPasswordClient(password, user.passwordHash))) {
            throw new Error('Invalid email or password.');
          }
          localStorage.setItem(STATIC_SESSION_KEY, user.id);
          const settings = db.userSettings.find((s) => s.userId === user.id)!;
          return { user: sanitizeStaticUser(user), settings, token: 'static-session' };
        }
      ),

    signup: (payload: {
      name: string;
      email: string;
      password: string;
      currency: CurrencyCode;
      openingBalance: number;
    }) =>
      withStaticFallback(
        async () => {
          const res = await request<{ user: UserProfile; settings: UserSettings; token: string }>(
            '/api/auth/signup',
            { method: 'POST', body: JSON.stringify(payload) }
          );
          setInMemoryToken(res.token);
          return { ...res, user: normalizeUser(res.user) };
        },
        async () => {
          const name = payload.name.trim();
          const email = payload.email.trim().toLowerCase();
          if (name.length < 2) throw new Error('Name must be at least 2 characters.');
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid email address.');
          if (payload.password.length < 6) throw new Error('Password must be at least 6 characters.');

          const db = readStaticDb();
          if (db.users.some((u) => u.email === email)) {
            throw new Error('An account with this email already exists.');
          }

          const uid = genId('usr');
          const now = new Date().toISOString();
          const newUser: StaticStoredUser = {
            id: uid,
            name,
            email,
            passwordHash: await hashPasswordClient(payload.password),
            profileImage: defaultAvatarImg,
            currency: payload.currency || 'PKR',
            openingBalance: roundMoney(payload.openingBalance || 0),
            createdAt: now,
          };
          const settings: UserSettings = {
            id: genId('set'),
            userId: uid,
            theme: 'light',
            currency: newUser.currency,
            language: 'en',
            notificationPreferences: {
              budgetAlerts: true,
              billReminders: true,
              goalReminders: true,
              recurringReminders: true,
              monthlySummary: true,
            },
          };
          db.users.push(newUser);
          db.userSettings.push(settings);
          db.notifications.push({
            id: genId('notif'),
            userId: uid,
            title: 'Welcome to PennyWise AI',
            message:
              'Your personal finance workspace is ready. Log your first income or expense, or create a monthly budget.',
            notificationType: 'monthly_summary',
            isRead: false,
            createdAt: now,
          });
          writeStaticDb(db);
          localStorage.setItem(STATIC_SESSION_KEY, uid);
          return { user: sanitizeStaticUser(newUser), settings, token: 'static-session' };
        }
      ),

    logout: () =>
      withStaticFallback(
        async () => {
          await request('/api/auth/logout', { method: 'POST' });
          setInMemoryToken(null);
        },
        () => {
          localStorage.removeItem(STATIC_SESSION_KEY);
          setInMemoryToken(null);
        }
      ),

    forgotPassword: (email: string) =>
      withStaticFallback(
        () =>
          request<{ ok: boolean; message: string; previewResetCode?: string }>(
            '/api/auth/forgot-password',
            { method: 'POST', body: JSON.stringify({ email }) }
          ),
        async () => {
          const db = readStaticDb();
          const user = db.users.find((u) => u.email === email.trim().toLowerCase());
          if (!user) {
            return {
              ok: true,
              message:
                'If an account matches this email, a reset verification code has been generated.',
            };
          }
          const code = String(Math.floor(100000 + Math.random() * 900000));
          user.resetCodeHash = await sha256Hex(code);
          user.resetCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
          writeStaticDb(db);
          return {
            ok: true,
            message: 'A 6-digit password reset code has been issued (valid for 15 minutes).',
            previewResetCode: code,
          };
        }
      ),

    resetPassword: (email: string, code: string, newPassword: string) =>
      withStaticFallback(
        () =>
          request<{ ok: boolean; message: string }>('/api/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ email, code, newPassword }),
          }),
        async () => {
          if (newPassword.length < 6) throw new Error('New password must be at least 6 characters.');
          const db = readStaticDb();
          const user = db.users.find((u) => u.email === email.trim().toLowerCase());
          const codeHash = await sha256Hex(code.trim());
          if (
            !user ||
            !user.resetCodeHash ||
            !user.resetCodeExpiresAt ||
            new Date(user.resetCodeExpiresAt).getTime() < Date.now() ||
            user.resetCodeHash !== codeHash
          ) {
            throw new Error('Invalid or expired reset verification code.');
          }
          user.passwordHash = await hashPasswordClient(newPassword);
          user.resetCodeHash = null;
          user.resetCodeExpiresAt = null;
          writeStaticDb(db);
          return { ok: true, message: 'Password updated successfully. You can now sign in.' };
        }
      ),

    updateProfile: (
      payload: Partial<Pick<UserProfile, 'name' | 'currency' | 'openingBalance' | 'profileImage'>>
    ) =>
      withStaticFallback(
        async () => {
          const res = await request<{ user: UserProfile }>('/api/auth/profile', {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
          return { user: normalizeUser(res.user) };
        },
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const user = db.users.find((u) => u.id === uid);
          if (!user) throw new Error('User not found');
          if (payload.name !== undefined) user.name = payload.name.trim();
          if (payload.currency && SUPPORTED_CURRENCIES.includes(payload.currency)) {
            user.currency = payload.currency;
            const s = db.userSettings.find((st) => st.userId === uid);
            if (s) s.currency = payload.currency;
          }
          if (payload.openingBalance !== undefined) {
            user.openingBalance = roundMoney(payload.openingBalance);
          }
          if (payload.profileImage !== undefined) user.profileImage = payload.profileImage;
          writeStaticDb(db);
          return { user: sanitizeStaticUser(user) };
        }
      ),

    exportAll: () =>
      withStaticFallback(
        () => request<Record<string, unknown>>('/api/auth/export'),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const user = db.users.find((u) => u.id === uid)!;
          return {
            exportedAt: new Date().toISOString(),
            user: sanitizeStaticUser(user),
            settings: db.userSettings.find((s) => s.userId === uid) || null,
            transactions: db.transactions.filter((t) => t.userId === uid && !t.deletedAt),
            budgets: db.budgets.filter((b) => b.userId === uid),
            savingsGoals: db.savingsGoals.filter((g) => g.userId === uid),
            savingsContributions: db.savingsContributions.filter((c) => c.userId === uid),
            recurringRules: db.recurringRules.filter((r) => r.userId === uid),
          };
        }
      ),

    deleteAccount: () =>
      withStaticFallback(
        async () => {
          await request('/api/auth/account', { method: 'DELETE' });
          setInMemoryToken(null);
        },
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          db.users = db.users.filter((u) => u.id !== uid);
          db.transactions = db.transactions.filter((t) => t.userId !== uid);
          db.budgets = db.budgets.filter((b) => b.userId !== uid);
          db.savingsGoals = db.savingsGoals.filter((g) => g.userId !== uid);
          db.savingsContributions = db.savingsContributions.filter((c) => c.userId !== uid);
          db.notifications = db.notifications.filter((n) => n.userId !== uid);
          db.userSettings = db.userSettings.filter((s) => s.userId !== uid);
          db.recurringRules = db.recurringRules.filter((r) => r.userId !== uid);
          writeStaticDb(db);
          localStorage.removeItem(STATIC_SESSION_KEY);
          setInMemoryToken(null);
        }
      ),
  },

  settings: {
    get: () =>
      withStaticFallback(
        () => request<{ settings: UserSettings }>('/api/settings'),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          return { settings: db.userSettings.find((s) => s.userId === uid)! };
        }
      ),
    update: (payload: {
      theme?: ThemeMode;
      currency?: CurrencyCode;
      language?: string;
      notificationPreferences?: Partial<NotificationPreferences>;
    }) =>
      withStaticFallback(
        () =>
          request<{ settings: UserSettings }>('/api/settings', {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const s = db.userSettings.find((st) => st.userId === uid)!;
          if (payload.theme) s.theme = payload.theme;
          if (payload.currency) {
            s.currency = payload.currency;
            const u = db.users.find((item) => item.id === uid);
            if (u) u.currency = payload.currency;
          }
          if (payload.language) s.language = payload.language;
          if (payload.notificationPreferences) {
            s.notificationPreferences = {
              ...s.notificationPreferences,
              ...payload.notificationPreferences,
            };
          }
          writeStaticDb(db);
          return { settings: s };
        }
      ),
  },

  transactions: {
    list: () =>
      withStaticFallback(
        () => request<{ transactions: Transaction[] }>('/api/transactions'),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const list = getActiveTransactions(db.transactions.filter((t) => t.userId === uid)).sort(
            (a, b) =>
              `${b.transactionDate}T${b.transactionTime}`.localeCompare(
                `${a.transactionDate}T${a.transactionTime}`
              )
          );
          return { transactions: list };
        }
      ),

    create: (payload: Omit<Transaction, 'id' | 'userId' | 'deletedAt' | 'createdAt' | 'updatedAt'>) =>
      withStaticFallback(
        () =>
          request<{ transaction: Transaction }>('/api/transactions', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const now = new Date().toISOString();
          const tx: Transaction = {
            ...payload,
            id: genId('tx'),
            userId: uid,
            amount: roundMoney(payload.amount),
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          db.transactions.push(tx);
          if (tx.type === 'expense') checkStaticBudgetAlerts(db, uid, tx.category);
          writeStaticDb(db);
          return { transaction: tx };
        }
      ),

    update: (
      id: string,
      payload: Partial<Omit<Transaction, 'id' | 'userId' | 'deletedAt' | 'createdAt' | 'updatedAt'>>
    ) =>
      withStaticFallback(
        () =>
          request<{ transaction: Transaction }>(`/api/transactions/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const target = db.transactions.find((t) => t.id === id && t.userId === uid && !t.deletedAt);
          if (!target) throw new Error('Transaction not found.');
          Object.assign(target, payload, {
            amount: payload.amount !== undefined ? roundMoney(payload.amount) : target.amount,
            updatedAt: new Date().toISOString(),
          });
          if (target.type === 'expense') checkStaticBudgetAlerts(db, uid, target.category);
          writeStaticDb(db);
          return { transaction: target };
        }
      ),

    remove: (id: string) =>
      withStaticFallback(
        () => request<{ ok: boolean }>(`/api/transactions/${id}`, { method: 'DELETE' }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const target = db.transactions.find((t) => t.id === id && t.userId === uid);
          if (target) target.deletedAt = new Date().toISOString();
          writeStaticDb(db);
          return { ok: true };
        }
      ),
  },

  budgets: {
    list: () =>
      withStaticFallback(
        () => request<{ budgets: Budget[] }>('/api/budgets'),
        () => {
          const uid = getActiveStaticUserId();
          return { budgets: readStaticDb().budgets.filter((b) => b.userId === uid) };
        }
      ),

    create: (payload: Omit<Budget, 'id' | 'userId' | 'createdAt'>) =>
      withStaticFallback(
        () =>
          request<{ budget: Budget }>('/api/budgets', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const budget: Budget = {
            ...payload,
            id: genId('bdg'),
            userId: uid,
            amount: roundMoney(payload.amount),
            createdAt: new Date().toISOString(),
          };
          db.budgets.push(budget);
          checkStaticBudgetAlerts(db, uid, budget.category);
          writeStaticDb(db);
          return { budget };
        }
      ),

    update: (id: string, payload: Partial<Omit<Budget, 'id' | 'userId' | 'createdAt'>>) =>
      withStaticFallback(
        () =>
          request<{ budget: Budget }>(`/api/budgets/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const target = db.budgets.find((b) => b.id === id && b.userId === uid);
          if (!target) throw new Error('Budget not found.');
          Object.assign(target, payload);
          writeStaticDb(db);
          return { budget: target };
        }
      ),

    remove: (id: string) =>
      withStaticFallback(
        () => request<{ ok: boolean }>(`/api/budgets/${id}`, { method: 'DELETE' }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          db.budgets = db.budgets.filter((b) => !(b.id === id && b.userId === uid));
          writeStaticDb(db);
          return { ok: true };
        }
      ),
  },

  goals: {
    list: () =>
      withStaticFallback(
        () =>
          request<{ goals: SavingsGoal[]; contributions: SavingsContribution[] }>('/api/goals'),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          return {
            goals: db.savingsGoals.filter((g) => g.userId === uid),
            contributions: db.savingsContributions
              .filter((c) => c.userId === uid)
              .sort((a, b) => b.contributionDate.localeCompare(a.contributionDate)),
          };
        }
      ),

    create: (payload: Omit<SavingsGoal, 'id' | 'userId' | 'status' | 'createdAt'>) =>
      withStaticFallback(
        () =>
          request<{ goal: SavingsGoal }>('/api/goals', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const now = new Date().toISOString();
          const goal: SavingsGoal = {
            ...payload,
            id: genId('gol'),
            userId: uid,
            targetAmount: roundMoney(payload.targetAmount),
            savedAmount: roundMoney(payload.savedAmount),
            status: payload.savedAmount >= payload.targetAmount ? 'completed' : 'active',
            createdAt: now,
          };
          db.savingsGoals.push(goal);
          if (goal.savedAmount > 0) {
            db.savingsContributions.push({
              id: genId('cnt'),
              userId: uid,
              goalId: goal.id,
              amount: goal.savedAmount,
              currency: goal.currency,
              contributionDate: now.slice(0, 10),
              note: 'Initial goal deposit',
              createdAt: now,
            });
          }
          writeStaticDb(db);
          return { goal };
        }
      ),

    contribute: (id: string, payload: { amount: number; contributionDate: string; note: string }) =>
      withStaticFallback(
        () =>
          request<{ goal: SavingsGoal; contribution: SavingsContribution }>(
            `/api/goals/${id}/contribute`,
            {
              method: 'POST',
              body: JSON.stringify(payload),
            }
          ),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const target = db.savingsGoals.find((g) => g.id === id && g.userId === uid);
          if (!target) throw new Error('Savings goal not found.');
          target.savedAmount = roundMoney(target.savedAmount + payload.amount);
          if (target.savedAmount >= target.targetAmount) target.status = 'completed';
          const contribution: SavingsContribution = {
            id: genId('cnt'),
            userId: uid,
            goalId: id,
            amount: roundMoney(payload.amount),
            currency: target.currency,
            contributionDate: payload.contributionDate,
            note: payload.note || 'Savings deposit',
            createdAt: new Date().toISOString(),
          };
          db.savingsContributions.push(contribution);
          writeStaticDb(db);
          return { goal: target, contribution };
        }
      ),

    remove: (id: string) =>
      withStaticFallback(
        () => request<{ ok: boolean }>(`/api/goals/${id}`, { method: 'DELETE' }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          db.savingsGoals = db.savingsGoals.filter((g) => !(g.id === id && g.userId === uid));
          db.savingsContributions = db.savingsContributions.filter(
            (c) => !(c.goalId === id && c.userId === uid)
          );
          writeStaticDb(db);
          return { ok: true };
        }
      ),
  },

  recurring: {
    list: () =>
      withStaticFallback(
        () => request<{ recurringRules: RecurringRule[] }>('/api/recurring'),
        () => {
          const uid = getActiveStaticUserId();
          return { recurringRules: readStaticDb().recurringRules.filter((r) => r.userId === uid) };
        }
      ),

    create: (payload: Omit<RecurringRule, 'id' | 'userId' | 'active' | 'createdAt'>) =>
      withStaticFallback(
        () =>
          request<{ recurringRule: RecurringRule }>('/api/recurring', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const rule: RecurringRule = {
            ...payload,
            id: genId('rec'),
            userId: uid,
            amount: roundMoney(payload.amount),
            active: true,
            createdAt: new Date().toISOString(),
          };
          db.recurringRules.push(rule);
          writeStaticDb(db);
          return { recurringRule: rule };
        }
      ),

    record: (id: string) =>
      withStaticFallback(
        () =>
          request<{ transaction: Transaction; recurringRule: RecurringRule }>(
            `/api/recurring/${id}/record`,
            { method: 'POST' }
          ),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const rule = db.recurringRules.find((r) => r.id === id && r.userId === uid);
          if (!rule) throw new Error('Recurring rule not found.');
          const now = new Date().toISOString();
          const tx: Transaction = {
            id: genId('tx'),
            userId: uid,
            title: rule.title,
            amount: rule.amount,
            currency: rule.currency,
            type: rule.type,
            category: rule.category,
            paymentMethod: rule.paymentMethod,
            description: rule.description || `Recurring ${rule.interval} entry`,
            transactionDate: now.slice(0, 10),
            transactionTime: new Date().toTimeString().slice(0, 5),
            receiptUrl: null,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          db.transactions.push(tx);
          const nextDue = new Date(`${rule.nextDueDate}T00:00:00`);
          if (rule.interval === 'weekly') nextDue.setDate(nextDue.getDate() + 7);
          else nextDue.setMonth(nextDue.getMonth() + 1);
          rule.nextDueDate = nextDue.toISOString().slice(0, 10);
          if (tx.type === 'expense') checkStaticBudgetAlerts(db, uid, tx.category);
          writeStaticDb(db);
          return { transaction: tx, recurringRule: rule };
        }
      ),

    remove: (id: string) =>
      withStaticFallback(
        () => request<{ ok: boolean }>(`/api/recurring/${id}`, { method: 'DELETE' }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          db.recurringRules = db.recurringRules.filter((r) => !(r.id === id && r.userId === uid));
          writeStaticDb(db);
          return { ok: true };
        }
      ),
  },

  notifications: {
    list: () =>
      withStaticFallback(
        () => request<{ notifications: AppNotification[] }>('/api/notifications'),
        () => {
          const uid = getActiveStaticUserId();
          return {
            notifications: readStaticDb()
              .notifications.filter((n) => n.userId === uid)
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
          };
        }
      ),

    markRead: (id: string) =>
      withStaticFallback(
        () => request<{ ok: boolean }>(`/api/notifications/${id}/read`, { method: 'PATCH' }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const n = db.notifications.find((item) => item.id === id && item.userId === uid);
          if (n) n.isRead = true;
          writeStaticDb(db);
          return { ok: true };
        }
      ),

    markAllRead: () =>
      withStaticFallback(
        () => request<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          for (const n of db.notifications) {
            if (n.userId === uid) n.isRead = true;
          }
          writeStaticDb(db);
          return { ok: true };
        }
      ),

    scan: () =>
      withStaticFallback(
        () => request<{ createdCount: number }>('/api/notifications/scan', { method: 'POST' }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const today = new Date().toISOString().slice(0, 10);
          const soon = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
          let createdCount = 0;

          for (const r of db.recurringRules.filter(
            (item) => item.userId === uid && item.active && item.nextDueDate <= soon
          )) {
            const title = `Upcoming ${r.category === 'Bills' ? 'Bill' : 'Recurring'}: ${r.title}`;
            if (
              !db.notifications.some(
                (n) => n.userId === uid && n.title === title && n.createdAt.slice(0, 10) === today
              )
            ) {
              db.notifications.unshift({
                id: genId('notif'),
                userId: uid,
                title,
                message: `${r.title} (${formatMoney(r.amount, r.currency)}) is scheduled for ${r.nextDueDate}.`,
                notificationType: r.category === 'Bills' ? 'bill_reminder' : 'recurring_reminder',
                isRead: false,
                createdAt: new Date().toISOString(),
              });
              createdCount++;
            }
          }
          writeStaticDb(db);
          return { createdCount };
        }
      ),
  },

  ai: {
    askAssistant: (
      question: string,
      history: Array<{ role: 'user' | 'assistant'; content: string }>
    ) =>
      withStaticFallback(
        () =>
          request<{ reply: string }>('/api/ai/assistant', {
            method: 'POST',
            body: JSON.stringify({ question, history }),
          }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const user = db.users.find((u) => u.id === uid)!;
          return { reply: staticAssistantReply(db, user, question) };
        }
      ),

    categorize: (title: string, description: string, type: 'expense' | 'income') =>
      withStaticFallback(
        () =>
          request<{ category: string; confidence: number; reason: string }>('/api/ai/categorize', {
            method: 'POST',
            body: JSON.stringify({ title, description, type }),
          }),
        () => staticCategorize(title, description, type)
      ),

    scanReceipt: (imageBase64: string, mimeType: string) =>
      withStaticFallback(
        () =>
          request<{ result: ReceiptScanResult }>('/api/ai/scan-receipt', {
            method: 'POST',
            body: JSON.stringify({ imageBase64, mimeType }),
          }),
        () => {
          const uid = getActiveStaticUserId();
          const db = readStaticDb();
          const user = db.users.find((u) => u.id === uid);
          return {
            result: {
              merchantName: 'Receipt Expense',
              date: new Date().toISOString().slice(0, 10),
              time: new Date().toTimeString().slice(0, 5),
              totalAmount: 0,
              currencyDetected: user?.currency || 'PKR',
              items: [],
              suggestedCategory: EXPENSE_CATEGORIES[0],
              notes:
                'Static GitHub Pages hosting does not run a server AI endpoint; please enter or confirm the receipt total before saving.',
            },
          };
        }
      ),

    parseVoice: (payload: { transcript?: string; audioBase64?: string; mimeType?: string }) =>
      withStaticFallback(
        () =>
          request<{ result: VoiceParseResult }>('/api/ai/parse-voice', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        () => {
          if (!payload.transcript?.trim()) {
            throw new Error(
              'On static hosting, please type your voice phrase in the command box and click Parse.'
            );
          }
          return { result: staticParseVoice(payload.transcript) };
        }
      ),
  },
};
