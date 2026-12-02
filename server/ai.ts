import { GoogleGenAI, Type } from '@google/genai';
import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  ReceiptScanResult,
  SUPPORTED_CURRENCIES,
  VoiceParseResult,
} from '../src/types';
import { DatabaseSchema, StoredUser } from './store';
import {
  calculateBudgetStatus,
  calculateFinancialSummary,
  calculateGoalProgress,
  getActiveTransactions,
} from '../src/utils/finance';
import { convertCurrency, formatMoney, roundMoney } from '../src/utils/currencies';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildUserFinancialContext(user: StoredUser, db: DatabaseSchema) {
  const currency = user.currency || 'PKR';
  const userTxs = getActiveTransactions(db.transactions.filter((t) => t.userId === user.id));
  const userBudgets = db.budgets.filter((b) => b.userId === user.id);
  const userGoals = db.savingsGoals.filter((g) => g.userId === user.id);
  const userContributions = db.savingsContributions.filter((c) => c.userId === user.id);

  const summary = calculateFinancialSummary(userTxs, user.openingBalance || 0, currency);

  const categoryExpenses: Record<string, number> = {};
  const categoryIncome: Record<string, number> = {};
  const monthlyTotals: Record<string, { income: number; expenses: number }> = {};

  for (const tx of userTxs) {
    const amt = convertCurrency(tx.amount, tx.currency || 'PKR', currency);
    const month = tx.transactionDate.slice(0, 7);
    if (!monthlyTotals[month]) monthlyTotals[month] = { income: 0, expenses: 0 };
    if (tx.type === 'expense') {
      categoryExpenses[tx.category] = roundMoney((categoryExpenses[tx.category] || 0) + amt);
      monthlyTotals[month].expenses = roundMoney(monthlyTotals[month].expenses + amt);
    } else {
      categoryIncome[tx.category] = roundMoney((categoryIncome[tx.category] || 0) + amt);
      monthlyTotals[month].income = roundMoney(monthlyTotals[month].income + amt);
    }
  }

  const budgetStatuses = userBudgets.map((b) => {
    const st = calculateBudgetStatus(b, userTxs, currency);
    return {
      category: b.category,
      period: b.period,
      startDate: b.startDate,
      endDate: b.endDate,
      limit: st.budgetAmount,
      spent: st.spent,
      remaining: st.remaining,
      utilizationPercent: st.utilization,
      status: st.status,
    };
  });

  const goalsSummary = userGoals.map((g) => {
    const p = calculateGoalProgress(g, currency);
    return {
      goalName: g.goalName,
      targetAmount: p.target,
      savedAmount: p.saved,
      remaining: p.remaining,
      progressPercent: p.percentage,
      targetDate: g.targetDate,
      status: g.status,
    };
  });

  // Sort recent 50 transactions for granular Q&A without blowing context
  const recentTransactions = [...userTxs]
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate))
    .slice(0, 50)
    .map((tx) => ({
      date: tx.transactionDate,
      type: tx.type,
      title: tx.title,
      category: tx.category,
      amount: convertCurrency(tx.amount, tx.currency || 'PKR', currency),
      originalAmount: tx.amount,
      originalCurrency: tx.currency,
      paymentMethod: tx.paymentMethod,
      description: tx.description,
    }));

  return {
    userName: user.name,
    primaryCurrency: currency,
    openingBalance: user.openingBalance || 0,
    asOfDate: new Date().toISOString().slice(0, 10),
    summary: {
      totalBalance: summary.totalBalance,
      totalBalanceFormatted: formatMoney(summary.totalBalance, currency),
      totalIncome: summary.totalIncome,
      totalExpenses: summary.totalExpenses,
      totalSavings: summary.totalSavings,
      savingsPercentage: summary.savingsPercentage,
      currentMonthIncome: summary.monthlyIncome,
      currentMonthExpenses: summary.monthlyExpenses,
      currentMonthSavings: summary.monthlySavings,
      previousMonthIncome: summary.prevMonthIncome,
      previousMonthExpenses: summary.prevMonthExpenses,
      averageDailySpendingThisMonth: summary.averageDailySpending,
      activeTransactionCount: summary.activeTransactionCount,
    },
    expenseTotalsByCategory: categoryExpenses,
    incomeTotalsByCategory: categoryIncome,
    monthlyTotals,
    budgets: budgetStatuses,
    savingsGoals: goalsSummary,
    totalSavingsContributionsRecorded: userContributions.length,
    recentTransactions,
  };
}

export async function runFinancialAssistant(
  user: StoredUser,
  db: DatabaseSchema,
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>
): Promise<string> {
  const ai = getAiClient();
  const context = buildUserFinancialContext(user, db);

  const systemInstruction = `You are PennyWise AI, a personal finance advisor embedded inside the user's PennyWise AI expense tracker.
STRICT GROUNDING RULES:
1. You MUST base every number, category, transaction, budget, balance, and comparison strictly on the USER_FINANCIAL_CONTEXT JSON below.
2. NEVER invent, fabricate, or hallucinate transactions, balances, categories, or financial figures. If the user has 0 transactions or no data for a period, state that clearly and offer actionable next steps.
3. Whenever providing future projections, monthly expense predictions, or forecasts, explicitly label them as "Estimate" (not a guaranteed outcome) and show the simple formula/baseline from their actual historical data.
4. Format all monetary amounts clearly in the user's primary currency (${context.primaryCurrency}) matching the summary formatting.
5. Be concise, practical, encouraging, and structured with clear bullet points when comparing categories or giving budget recommendations.

USER_FINANCIAL_CONTEXT:
${JSON.stringify(context, null, 2)}`;

  const contents = [
    ...history.slice(-10).map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    })),
    {
      role: 'user',
      parts: [{ text: question }],
    },
  ];

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction,
    },
  });

  return (response.text ?? 'I could not generate a response right now. Please try again.').trim();
}

export async function suggestExpenseCategory(
  title: string,
  description: string,
  type: 'expense' | 'income'
): Promise<{ category: string; confidence: number; reason: string }> {
  const ai = getAiClient();
  const allowedCategories = type === 'expense' ? [...EXPENSE_CATEGORIES] : [...INCOME_CATEGORIES];

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Classify this ${type} transaction into the best matching category from: ${allowedCategories.join(', ')}.
Title: "${title}"
Description: "${description}"`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            enum: allowedCategories,
          },
          confidence: {
            type: Type.NUMBER,
            description: 'Confidence score from 0 to 1',
          },
          reason: {
            type: Type.STRING,
            description: 'Brief 1-sentence reason for choosing this category',
          },
        },
        required: ['category', 'confidence', 'reason'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    category?: string;
    confidence?: number;
    reason?: string;
  };
  const fallback = allowedCategories[allowedCategories.length - 1];
  const category = allowedCategories.includes(parsed.category as never)
    ? (parsed.category as string)
    : fallback;

  return {
    category,
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.8,
    reason: parsed.reason || `Matched to ${category}`,
  };
}

export async function scanReceiptImage(
  imageBase64: string,
  mimeType: string,
  defaultCurrency: CurrencyCode
): Promise<ReceiptScanResult> {
  const ai = getAiClient();
  const today = new Date().toISOString().slice(0, 10);

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text: `Extract receipt details from this image. Today's date is ${today}. If currency isn't explicit, default to ${defaultCurrency}. Map suggestedCategory strictly to one of: ${EXPENSE_CATEGORIES.join(', ')}. If date or time is unreadable, use "${today}" and "12:00". Extract readable line items as concise strings.`,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          merchantName: { type: Type.STRING },
          date: { type: Type.STRING, description: 'YYYY-MM-DD' },
          time: { type: Type.STRING, description: 'HH:mm' },
          totalAmount: { type: Type.NUMBER },
          currencyDetected: { type: Type.STRING, enum: [...SUPPORTED_CURRENCIES] },
          items: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          suggestedCategory: {
            type: Type.STRING,
            enum: [...EXPENSE_CATEGORIES],
          },
          notes: { type: Type.STRING },
        },
        required: ['merchantName', 'date', 'totalAmount', 'suggestedCategory', 'items'],
      },
    },
  });

  const raw = JSON.parse((response.text ?? '{}').trim()) as Partial<ReceiptScanResult>;
  const safeCategory = EXPENSE_CATEGORIES.includes(raw.suggestedCategory as never)
    ? raw.suggestedCategory!
    : 'Other';
  const safeCurrency = SUPPORTED_CURRENCIES.includes(raw.currencyDetected as never)
    ? raw.currencyDetected!
    : defaultCurrency;

  return {
    merchantName: raw.merchantName?.trim() || 'Receipt Purchase',
    date: /^\d{4}-\d{2}-\d{2}$/.test(raw.date || '') ? raw.date! : today,
    time: /^\d{2}:\d{2}$/.test(raw.time || '') ? raw.time! : '12:00',
    totalAmount: typeof raw.totalAmount === 'number' && raw.totalAmount > 0 ? roundMoney(raw.totalAmount) : 0,
    currencyDetected: safeCurrency,
    items: Array.isArray(raw.items) ? raw.items.slice(0, 20) : [],
    suggestedCategory: safeCategory,
    notes: raw.notes?.trim() || '',
  };
}

export async function parseVoiceTransaction(params: {
  transcript?: string;
  audioBase64?: string;
  mimeType?: string;
}): Promise<VoiceParseResult> {
  const ai = getAiClient();
  let finalTranscript = (params.transcript || '').trim();

  if (!finalTranscript && params.audioBase64 && params.mimeType) {
    const transcribeRes = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.audioBase64,
            },
          },
          {
            text: 'Transcribe the user spoken financial transaction command accurately in English.',
          },
        ],
      },
    });
    finalTranscript = (transcribeRes.text ?? '').trim();
  }

  if (!finalTranscript) {
    throw new Error('No speech or transcript detected. Please speak clearly or type your voice command.');
  }

  const today = new Date().toISOString().slice(0, 10);
  const allCategories = Array.from(new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES]));

  const parseRes = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Parse this spoken transaction command into structured fields. Today's date is ${today}.
Command: "${finalTranscript}"
Expense categories: ${EXPENSE_CATEGORIES.join(', ')}
Income categories: ${INCOME_CATEGORIES.join(', ')}
Payment methods: ${PAYMENT_METHODS.join(', ')}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: ['expense', 'income'] },
          amount: { type: Type.NUMBER },
          title: { type: Type.STRING },
          category: { type: Type.STRING, enum: allCategories },
          paymentMethod: { type: Type.STRING, enum: [...PAYMENT_METHODS] },
          transactionDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
          description: { type: Type.STRING },
        },
        required: ['type', 'amount', 'title', 'category', 'paymentMethod', 'transactionDate'],
      },
    },
  });

  const parsed = JSON.parse((parseRes.text ?? '{}').trim()) as Partial<VoiceParseResult>;
  const txType = parsed.type === 'income' ? 'income' : 'expense';
  const validCategories = txType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const safeCat = validCategories.includes(parsed.category as never) ? parsed.category! : 'Other';
  const safePm = PAYMENT_METHODS.includes(parsed.paymentMethod as never)
    ? parsed.paymentMethod!
    : 'Cash';

  return {
    transcript: finalTranscript,
    type: txType,
    amount: typeof parsed.amount === 'number' && parsed.amount > 0 ? roundMoney(parsed.amount) : 0,
    title: parsed.title?.trim() || finalTranscript.slice(0, 60),
    category: safeCat,
    paymentMethod: safePm,
    transactionDate: /^\d{4}-\d{2}-\d{2}$/.test(parsed.transactionDate || '')
      ? parsed.transactionDate!
      : today,
    description: parsed.description?.trim() || `Voice entry: "${finalTranscript}"`,
  };
}
