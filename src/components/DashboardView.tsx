import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Camera,
  Mic,
  PiggyBank,
  Plus,
  Target,
  Wallet,
} from 'lucide-react';
import { Budget, CurrencyCode, SavingsGoal, Transaction, TransactionType } from '../types';
import { convertCurrency, formatMoney, roundMoney } from '../utils/currencies';
import {
  calculateBudgetStatus,
  calculateFinancialSummary,
  calculateGoalProgress,
  getActiveTransactions,
} from '../utils/finance';

const CHART_COLORS = ['#14243A', '#16A878', '#2563EB', '#D97706', '#7C3AED', '#DC2626', '#0891B2'];

interface DashboardViewProps {
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  openingBalance: number;
  currency: CurrencyCode;
  loading: boolean;
  onQuickAdd: (type: TransactionType) => void;
  onOpenScanner: () => void;
  onOpenVoice: () => void;
  onNavigate: (tab: 'transactions' | 'budgets' | 'goals' | 'analytics' | 'assistant') => void;
}

export function DashboardView({
  transactions,
  budgets,
  goals,
  openingBalance,
  currency,
  loading,
  onQuickAdd,
  onOpenScanner,
  onOpenVoice,
  onNavigate,
}: DashboardViewProps) {
  const activeTxs = useMemo(() => getActiveTransactions(transactions), [transactions]);
  const summary = useMemo(
    () => calculateFinancialSummary(activeTxs, openingBalance, currency),
    [activeTxs, openingBalance, currency]
  );

  // Overall or aggregate monthly budget status
  const monthlyBudgetSummary = useMemo(() => {
    const monthlyBudgets = budgets.filter((b) => b.period === 'monthly');
    const overall = monthlyBudgets.find((b) => b.category === 'Overall');
    if (overall) {
      return calculateBudgetStatus(overall, activeTxs, currency);
    }
    const totalLimit = monthlyBudgets.reduce(
      (sum, b) => sum + convertCurrency(b.amount, b.currency, currency),
      0
    );
    const totalSpent = monthlyBudgets.reduce(
      (sum, b) => sum + calculateBudgetStatus(b, activeTxs, currency).spent,
      0
    );
    const util = totalLimit > 0 ? roundMoney((totalSpent / totalLimit) * 100) : 0;
    return {
      budgetAmount: roundMoney(totalLimit),
      spent: roundMoney(totalSpent),
      remaining: roundMoney(totalLimit - totalSpent),
      utilization: util,
    };
  }, [budgets, activeTxs, currency]);

  // Monthly Income vs Expense + Spending Trend (last 6 months)
  const monthlySeries = useMemo(() => {
    const map = new Map<string, { month: string; income: number; expenses: number }>();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      map.set(key, { month: label, income: 0, expenses: 0 });
    }
    for (const tx of activeTxs) {
      const key = tx.transactionDate.slice(0, 7);
      const bucket = map.get(key);
      if (!bucket) continue;
      const amt = convertCurrency(tx.amount, tx.currency, currency);
      if (tx.type === 'income') bucket.income = roundMoney(bucket.income + amt);
      else bucket.expenses = roundMoney(bucket.expenses + amt);
    }
    return Array.from(map.values());
  }, [activeTxs, currency]);

  // Weekly Spending Chart (last 7 days)
  const weeklySeries = useMemo(() => {
    const days: Array<{ key: string; day: string; spent: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      days.push({
        key,
        day: d.toLocaleDateString('en-US', { weekday: 'short' }),
        spent: 0,
      });
    }
    for (const tx of activeTxs) {
      if (tx.type !== 'expense') continue;
      const match = days.find((d) => d.key === tx.transactionDate);
      if (match) {
        match.spent = roundMoney(match.spent + convertCurrency(tx.amount, tx.currency, currency));
      }
    }
    return days;
  }, [activeTxs, currency]);

  // Category-wise Expense Pie Chart
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of activeTxs) {
      if (tx.type !== 'expense') continue;
      const amt = convertCurrency(tx.amount, tx.currency, currency);
      totals.set(tx.category, roundMoney((totals.get(tx.category) || 0) + amt));
    }
    return Array.from(totals.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [activeTxs, currency]);

  // Savings Goals progress chart data
  const goalsChartData = useMemo(() => {
    return goals.slice(0, 5).map((g) => {
      const prog = calculateGoalProgress(g, currency);
      return {
        name: g.goalName.length > 14 ? `${g.goalName.slice(0, 13)}…` : g.goalName,
        saved: prog.saved,
        remaining: prog.remaining,
        percentage: prog.percentage,
      };
    });
  }, [goals, currency]);

  const recentTransactions = useMemo(() => activeTxs.slice(0, 6), [activeTxs]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse p-5"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
          <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Quick Actions Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onQuickAdd('expense')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14243A] hover:bg-[#1C3250] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Expense</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAdd('income')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16A878] hover:bg-[#13966A] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            <span>Add Income</span>
          </button>
          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Scan Receipt</span>
          </button>
          <button
            type="button"
            onClick={onOpenVoice}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Voice Entry</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('budgets')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Create Budget</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('goals')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Target className="w-3.5 h-3.5" />
            <span>Add Saving Goal</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>View Reports</span>
          </button>
        </div>
      </section>

      {/* Financial Overview Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-[#14243A] text-white rounded-xl p-5 border border-[#1E3352] flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Total Balance</span>
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="mt-3 font-mono-num text-2xl font-bold tracking-tight">
            {formatMoney(summary.totalBalance, currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-300 tabular-nums">
            Opening {formatMoney(openingBalance, currency)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0F172A] rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Income</span>
            <ArrowDownLeft className="w-4 h-4 text-[#16A878]" />
          </div>
          <p className="mt-3 font-mono-num text-xl font-bold text-[#172337] dark:text-white">
            {formatMoney(summary.totalIncome, currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            This month {formatMoney(summary.monthlyIncome, currency)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0F172A] rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Expenses</span>
            <ArrowUpRight className="w-4 h-4 text-red-600 dark:text-red-400" />
          </div>
          <p className="mt-3 font-mono-num text-xl font-bold text-[#172337] dark:text-white">
            {formatMoney(summary.totalExpenses, currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Avg daily {formatMoney(summary.averageDailySpending, currency)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0F172A] rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Savings</span>
            <PiggyBank className="w-4 h-4 text-[#16A878]" />
          </div>
          <p
            className={`mt-3 font-mono-num text-xl font-bold ${
              summary.totalSavings >= 0 ? 'text-[#16A878]' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatMoney(summary.totalSavings, currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Savings rate {summary.savingsPercentage.toFixed(1)}%
          </p>
        </div>

        <div className="bg-white dark:bg-[#0F172A] rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Monthly Budget</span>
            <span className="font-mono-num text-xs font-semibold text-slate-700 dark:text-slate-300">
              {monthlyBudgetSummary.budgetAmount > 0 ? `${monthlyBudgetSummary.utilization.toFixed(0)}%` : '—'}
            </span>
          </div>
          <p className="mt-3 font-mono-num text-xl font-bold text-[#172337] dark:text-white">
            {monthlyBudgetSummary.budgetAmount > 0
              ? formatMoney(monthlyBudgetSummary.remaining, currency)
              : 'Not Set'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {monthlyBudgetSummary.budgetAmount > 0
              ? `Remaining of ${formatMoney(monthlyBudgetSummary.budgetAmount, currency)}`
              : 'Set a limit in Budgets'}
          </p>
        </div>
      </section>

      {activeTxs.length === 0 ? (
        <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <h2 className="font-display text-lg font-bold text-[#14243A] dark:text-white">
            Your ledger is ready
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Add your first income or expense, scan a paper receipt, or use voice entry to populate real-time charts and AI financial insights.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onQuickAdd('expense')}
              className="px-4 py-2 rounded-lg bg-[#14243A] text-white text-xs font-semibold hover:bg-[#1C3250]"
            >
              Log First Expense
            </button>
            <button
              type="button"
              onClick={() => onQuickAdd('income')}
              className="px-4 py-2 rounded-lg bg-[#16A878] text-white text-xs font-semibold hover:bg-[#13966A]"
            >
              Record Income
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Charts Row 1: Income vs Expense & Monthly Spending Trend */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
                    Income vs. Expenses
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">6-month cash flow comparison</p>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="#64748b" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                    <Tooltip
                      formatter={(val) => formatMoney(Number(val) || 0, currency)}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#1E293B',
                        color: '#F8FAFC',
                        fontSize: '12px',
                        borderRadius: '8px',
                      }}
                    />
                    <Bar dataKey="income" name="Income" fill="#16A878" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#14243A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
                    Monthly Spending Trend
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Expense trajectory over 6 months</p>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthlySeries}>
                    <defs>
                      <linearGradient id="expenseTrendGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#16A878" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#16A878" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="#64748b" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                    <Tooltip
                      formatter={(val) => formatMoney(Number(val) || 0, currency)}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#1E293B',
                        color: '#F8FAFC',
                        fontSize: '12px',
                        borderRadius: '8px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="expenses"
                      name="Expenses"
                      stroke="#16A878"
                      strokeWidth={2}
                      fill="url(#expenseTrendGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Charts Row 2: Category Pie, Weekly Spending, Savings Progress */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
                Category Breakdown
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Share of total expenses</p>
              {categoryBreakdown.length === 0 ? (
                <p className="py-16 text-center text-xs text-slate-500">No expenses logged yet.</p>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryBreakdown}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={78}
                        paddingAngle={2}
                      >
                        {categoryBreakdown.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => formatMoney(Number(val) || 0, currency)}
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          borderColor: '#1E293B',
                          color: '#F8FAFC',
                          fontSize: '12px',
                          borderRadius: '8px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
              <div className="mt-2 space-y-1.5">
                {categoryBreakdown.slice(0, 4).map((cat, idx) => (
                  <div key={cat.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      {cat.name}
                    </span>
                    <span className="font-mono-num font-medium text-slate-900 dark:text-white">
                      {formatMoney(cat.value, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
                Weekly Spending
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Last 7 days daily outflow</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#64748b" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                    <Tooltip
                      formatter={(val) => formatMoney(Number(val) || 0, currency)}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#1E293B',
                        color: '#F8FAFC',
                        fontSize: '12px',
                        borderRadius: '8px',
                      }}
                    />
                    <Bar dataKey="spent" name="Spent" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
                    Savings Progress
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Active goal completion</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('goals')}
                  className="text-xs font-medium text-[#16A878] hover:underline"
                >
                  Manage
                </button>
              </div>
              {goalsChartData.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                    No savings goals created yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('goals')}
                    className="px-3 py-1.5 rounded-lg bg-[#16A878] text-white text-xs font-semibold"
                  >
                    Create Goal
                  </button>
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={goalsChartData} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis type="number" tick={{ fontSize: 10 }} stroke="#64748b" />
                      <YAxis type="category" dataKey="name" width={88} tick={{ fontSize: 11 }} stroke="#64748b" />
                      <Tooltip
                        formatter={(val) => formatMoney(Number(val) || 0, currency)}
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          borderColor: '#1E293B',
                          color: '#F8FAFC',
                          fontSize: '12px',
                          borderRadius: '8px',
                        }}
                      />
                      <Bar dataKey="saved" stackId="a" name="Saved" fill="#16A878" />
                      <Bar dataKey="remaining" stackId="a" name="Remaining" fill="#CBD5E1" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </section>

          {/* Recent Activity Table */}
          <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
                  Recent Activity
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Latest recorded transactions</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="text-xs font-semibold text-[#16A878] hover:underline"
              >
                View all transactions
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5 font-medium">Transaction</th>
                    <th className="py-3 px-4 font-medium">Category</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Payment Method</th>
                    <th className="py-3 px-5 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {recentTransactions.map((tx) => {
                    const converted = convertCurrency(tx.amount, tx.currency, currency);
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-5 font-medium text-[#172337] dark:text-slate-100">
                          {tx.title}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {tx.category}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono-num text-slate-500 dark:text-slate-400">
                          {tx.transactionDate}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {tx.paymentMethod}
                        </td>
                        <td
                          className={`py-3 px-5 text-right font-mono-num font-semibold ${
                            tx.type === 'income' ? 'text-[#16A878]' : 'text-[#172337] dark:text-white'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : '-'}
                          {formatMoney(converted, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
