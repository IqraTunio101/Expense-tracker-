import { Budget, CurrencyCode, SavingsGoal, Transaction } from '../types';
import { convertCurrency, roundMoney } from './currencies';

export interface FinancialSummary {
  totalBalance: number;
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  savingsPercentage: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlySavings: number;
  prevMonthExpenses: number;
  prevMonthIncome: number;
  averageDailySpending: number;
  activeTransactionCount: number;
}

export function getActiveTransactions(transactions: Transaction[]): Transaction[] {
  return transactions.filter((t) => !t.deletedAt);
}

export function toMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7); // YYYY-MM
}

export function getCurrentMonthKey(refDate = new Date()): string {
  const y = refDate.getFullYear();
  const m = String(refDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getPreviousMonthKey(refDate = new Date()): string {
  const d = new Date(refDate.getFullYear(), refDate.getMonth() - 1, 1);
  return getCurrentMonthKey(d);
}

export function calculateFinancialSummary(
  transactions: Transaction[],
  openingBalance: number,
  targetCurrency: CurrencyCode,
  refDate = new Date()
): FinancialSummary {
  const active = getActiveTransactions(transactions);
  const currentMonth = getCurrentMonthKey(refDate);
  const prevMonth = getPreviousMonthKey(refDate);

  let totalIncome = 0;
  let totalExpenses = 0;
  let monthlyIncome = 0;
  let monthlyExpenses = 0;
  let prevMonthIncome = 0;
  let prevMonthExpenses = 0;

  for (const tx of active) {
    const val = convertCurrency(tx.amount, tx.currency || 'PKR', targetCurrency);
    const txMonth = toMonthKey(tx.transactionDate);

    if (tx.type === 'income') {
      totalIncome += val;
      if (txMonth === currentMonth) monthlyIncome += val;
      if (txMonth === prevMonth) prevMonthIncome += val;
    } else {
      totalExpenses += val;
      if (txMonth === currentMonth) monthlyExpenses += val;
      if (txMonth === prevMonth) prevMonthExpenses += val;
    }
  }

  totalIncome = roundMoney(totalIncome);
  totalExpenses = roundMoney(totalExpenses);
  monthlyIncome = roundMoney(monthlyIncome);
  monthlyExpenses = roundMoney(monthlyExpenses);
  prevMonthIncome = roundMoney(prevMonthIncome);
  prevMonthExpenses = roundMoney(prevMonthExpenses);

  const totalSavings = roundMoney(totalIncome - totalExpenses);
  const totalBalance = roundMoney(openingBalance + totalIncome - totalExpenses);
  const savingsPercentage = totalIncome > 0 ? roundMoney((totalSavings / totalIncome) * 100) : 0;
  const monthlySavings = roundMoney(monthlyIncome - monthlyExpenses);

  const dayOfMonth = Math.max(1, refDate.getDate());
  const averageDailySpending = roundMoney(monthlyExpenses / dayOfMonth);

  return {
    totalBalance,
    totalIncome,
    totalExpenses,
    totalSavings,
    savingsPercentage,
    monthlyIncome,
    monthlyExpenses,
    monthlySavings,
    prevMonthExpenses,
    prevMonthIncome,
    averageDailySpending,
    activeTransactionCount: active.length,
  };
}

export interface BudgetStatus {
  budget: Budget;
  budgetAmount: number;
  spent: number;
  remaining: number;
  utilization: number;
  status: 'healthy' | 'warning' | 'exceeded';
}

export function calculateBudgetStatus(
  budget: Budget,
  transactions: Transaction[],
  targetCurrency: CurrencyCode
): BudgetStatus {
  const active = getActiveTransactions(transactions);
  const budgetAmount = convertCurrency(budget.amount, budget.currency || 'PKR', targetCurrency);

  let spent = 0;
  for (const tx of active) {
    if (tx.type !== 'expense') continue;
    if (tx.transactionDate < budget.startDate || tx.transactionDate > budget.endDate) continue;
    if (budget.category !== 'Overall' && tx.category !== budget.category) continue;
    spent += convertCurrency(tx.amount, tx.currency || 'PKR', targetCurrency);
  }

  spent = roundMoney(spent);
  const remaining = roundMoney(budgetAmount - spent);
  const utilization = budgetAmount > 0 ? roundMoney((spent / budgetAmount) * 100) : 0;

  let status: 'healthy' | 'warning' | 'exceeded' = 'healthy';
  if (utilization >= 100) status = 'exceeded';
  else if (utilization >= 80) status = 'warning';

  return {
    budget,
    budgetAmount,
    spent,
    remaining,
    utilization,
    status,
  };
}

export function calculateGoalProgress(goal: SavingsGoal, targetCurrency: CurrencyCode) {
  const target = convertCurrency(goal.targetAmount, goal.currency || 'PKR', targetCurrency);
  const saved = convertCurrency(goal.savedAmount, goal.currency || 'PKR', targetCurrency);
  const remaining = roundMoney(Math.max(0, target - saved));
  const percentage = target > 0 ? Math.min(100, roundMoney((saved / target) * 100)) : 0;
  return { target, saved, remaining, percentage };
}
