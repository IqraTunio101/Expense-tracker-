export const EXPENSE_CATEGORIES = [
  'Food',
  'Transportation',
  'Shopping',
  'Education',
  'Entertainment',
  'Healthcare',
  'Bills',
  'Rent',
  'Groceries',
  'Personal Care',
  'Travel',
  'Other',
] as const;

export const INCOME_CATEGORIES = [
  'Salary',
  'Freelancing',
  'Business',
  'Pocket Money',
  'Scholarship',
  'Gifts',
  'Other',
] as const;

export const PAYMENT_METHODS = [
  'Cash',
  'Bank',
  'JazzCash',
  'Easypaisa',
  'Debit Card',
  'Credit Card',
  'Other',
] as const;

export const SUPPORTED_CURRENCIES = ['PKR', 'USD', 'EUR', 'GBP', 'AED', 'SAR'] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];
export type TransactionType = 'expense' | 'income';
export type BudgetPeriod = 'monthly' | 'weekly';
export type ThemeMode = 'light' | 'dark';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  profileImage: string;
  currency: CurrencyCode;
  openingBalance: number;
  createdAt: string;
}

export interface NotificationPreferences {
  budgetAlerts: boolean;
  billReminders: boolean;
  goalReminders: boolean;
  recurringReminders: boolean;
  monthlySummary: boolean;
}

export interface UserSettings {
  id: string;
  userId: string;
  theme: ThemeMode;
  currency: CurrencyCode;
  language: string;
  notificationPreferences: NotificationPreferences;
}

export interface Transaction {
  id: string;
  userId: string;
  title: string;
  amount: number;
  currency: CurrencyCode;
  type: TransactionType;
  category: string;
  paymentMethod: PaymentMethod;
  description: string;
  transactionDate: string; // YYYY-MM-DD
  transactionTime: string; // HH:mm
  receiptUrl: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Budget {
  id: string;
  userId: string;
  category: string; // 'Overall' or one of EXPENSE_CATEGORIES
  amount: number;
  currency: CurrencyCode;
  period: BudgetPeriod;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  createdAt: string;
}

export interface SavingsGoal {
  id: string;
  userId: string;
  goalName: string;
  targetAmount: number;
  savedAmount: number;
  currency: CurrencyCode;
  targetDate: string; // YYYY-MM-DD
  status: 'active' | 'completed';
  createdAt: string;
}

export interface SavingsContribution {
  id: string;
  userId: string;
  goalId: string;
  amount: number;
  currency: CurrencyCode;
  contributionDate: string;
  note: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  notificationType: 'budget_alert' | 'bill_reminder' | 'goal_reminder' | 'recurring_reminder' | 'monthly_summary';
  isRead: boolean;
  createdAt: string;
}

export interface RecurringRule {
  id: string;
  userId: string;
  title: string;
  amount: number;
  currency: CurrencyCode;
  type: TransactionType;
  category: string;
  paymentMethod: PaymentMethod;
  description: string;
  interval: 'weekly' | 'monthly';
  nextDueDate: string;
  active: boolean;
  createdAt: string;
}

export interface ReceiptScanResult {
  merchantName: string;
  date: string;
  time: string;
  totalAmount: number;
  currencyDetected: CurrencyCode;
  items: string[];
  suggestedCategory: ExpenseCategory;
  notes: string;
}

export interface VoiceParseResult {
  transcript: string;
  type: TransactionType;
  amount: number;
  title: string;
  category: string;
  paymentMethod: PaymentMethod;
  transactionDate: string;
  description: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}
