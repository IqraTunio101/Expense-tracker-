import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { Budget, CurrencyCode, SavingsGoal, Transaction } from '../types';
import { convertCurrency, formatMoney, roundMoney } from '../utils/currencies';
import {
  calculateBudgetStatus,
  calculateFinancialSummary,
  getActiveTransactions,
} from '../utils/finance';
import {
  exportReportToExcel,
  exportReportToPdf,
  exportTransactionsToCsv,
} from '../utils/exports';

type ReportMode = 'daily' | 'weekly' | 'monthly' | 'annual' | 'income' | 'category' | 'savings' | 'budgets';
const COLORS = ['#14243A', '#16A878', '#2563EB', '#D97706', '#7C3AED', '#DC2626', '#0891B2'];

interface AnalyticsViewProps {
  userName: string;
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  openingBalance: number;
  currency: CurrencyCode;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function AnalyticsView({
  userName,
  transactions,
  budgets,
  goals,
  openingBalance,
  currency,
  onNotify,
}: AnalyticsViewProps) {
  const [reportMode, setReportMode] = useState<ReportMode>('monthly');
  const active = useMemo(() => getActiveTransactions(transactions), [transactions]);
  const summary = useMemo(
    () => calculateFinancialSummary(active, openingBalance, currency),
    [active, openingBalance, currency]
  );

  // Time-series generator based on selected report view
  const timeSeries = useMemo(() => {
    const map = new Map<string, { label: string; income: number; expenses: number; net: number }>();

    if (reportMode === 'daily') {
      const now = new Date();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 86400000);
        const key = d.toISOString().slice(0, 10);
        map.set(key, { label: key.slice(5), income: 0, expenses: 0, net: 0 });
      }
      for (const tx of active) {
        const bucket = map.get(tx.transactionDate);
        if (!bucket) continue;
        const amt = convertCurrency(tx.amount, tx.currency, currency);
        if (tx.type === 'income') bucket.income = roundMoney(bucket.income + amt);
        else bucket.expenses = roundMoney(bucket.expenses + amt);
        bucket.net = roundMoney(bucket.income - bucket.expenses);
      }
    } else if (reportMode === 'weekly') {
      const now = new Date();
      for (let w = 7; w >= 0; w--) {
        const end = new Date(now.getTime() - w * 7 * 86400000);
        const start = new Date(end.getTime() - 6 * 86400000);
        const key = `${start.toISOString().slice(0, 10)}_${end.toISOString().slice(0, 10)}`;
        map.set(key, {
          label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          income: 0,
          expenses: 0,
          net: 0,
        });
      }
      for (const tx of active) {
        for (const [rangeKey, bucket] of map.entries()) {
          const [s, e] = rangeKey.split('_');
          if (tx.transactionDate >= s && tx.transactionDate <= e) {
            const amt = convertCurrency(tx.amount, tx.currency, currency);
            if (tx.type === 'income') bucket.income = roundMoney(bucket.income + amt);
            else bucket.expenses = roundMoney(bucket.expenses + amt);
            bucket.net = roundMoney(bucket.income - bucket.expenses);
          }
        }
      }
    } else if (reportMode === 'annual') {
      for (const tx of active) {
        const year = tx.transactionDate.slice(0, 4);
        if (!map.has(year)) map.set(year, { label: year, income: 0, expenses: 0, net: 0 });
        const bucket = map.get(year)!;
        const amt = convertCurrency(tx.amount, tx.currency, currency);
        if (tx.type === 'income') bucket.income = roundMoney(bucket.income + amt);
        else bucket.expenses = roundMoney(bucket.expenses + amt);
        bucket.net = roundMoney(bucket.income - bucket.expenses);
      }
    } else {
      const now = new Date();
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        map.set(key, {
          label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
          income: 0,
          expenses: 0,
          net: 0,
        });
      }
      for (const tx of active) {
        const bucket = map.get(tx.transactionDate.slice(0, 7));
        if (!bucket) continue;
        const amt = convertCurrency(tx.amount, tx.currency, currency);
        if (tx.type === 'income') bucket.income = roundMoney(bucket.income + amt);
        else bucket.expenses = roundMoney(bucket.expenses + amt);
        bucket.net = roundMoney(bucket.income - bucket.expenses);
      }
    }

    return Array.from(map.values());
  }, [active, reportMode, currency]);

  const categoryTotals = useMemo(() => {
    const targetType = reportMode === 'income' ? 'income' : 'expense';
    const counts = new Map<string, number>();
    for (const tx of active) {
      if (tx.type !== targetType) continue;
      const amt = convertCurrency(tx.amount, tx.currency, currency);
      counts.set(tx.category, roundMoney((counts.get(tx.category) || 0) + amt));
    }
    return Array.from(counts.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [active, reportMode, currency]);

  const budgetPerf = useMemo(
    () =>
      budgets.map((b) => {
        const st = calculateBudgetStatus(b, active, currency);
        return {
          name: `${b.category} (${b.period})`,
          limit: st.budgetAmount,
          spent: st.spent,
          utilization: st.utilization,
        };
      }),
    [budgets, active, currency]
  );

  const handleExportPdf = () => {
    exportReportToPdf(userName, active, budgets, openingBalance, currency, reportMode.toUpperCase());
    onNotify('success', 'PDF report downloaded.');
  };

  const handleExportCsv = () => {
    exportTransactionsToCsv(active, currency);
    onNotify('success', 'CSV transaction report downloaded.');
  };

  const handleExportExcel = () => {
    exportReportToExcel(active, budgets, goals, openingBalance, currency);
    onNotify('success', 'Excel (.xlsx) workbook downloaded.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
          {(
            [
              { id: 'daily', label: 'Daily' },
              { id: 'weekly', label: 'Weekly' },
              { id: 'monthly', label: 'Monthly' },
              { id: 'annual', label: 'Annual' },
              { id: 'income', label: 'Income' },
              { id: 'category', label: 'Categories' },
              { id: 'savings', label: 'Savings' },
              { id: 'budgets', label: 'Budgets' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setReportMode(mode.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                reportMode === mode.id
                  ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14243A] text-white text-xs font-semibold hover:bg-[#1C3250] whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16A878] text-white text-xs font-semibold hover:bg-[#13966A] whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Report Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Income</p>
          <p className="mt-1 font-mono-num text-lg font-bold text-[#16A878]">
            {formatMoney(summary.totalIncome, currency)}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Expenses</p>
          <p className="mt-1 font-mono-num text-lg font-bold text-[#172337] dark:text-white">
            {formatMoney(summary.totalExpenses, currency)}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Net Savings</p>
          <p className="mt-1 font-mono-num text-lg font-bold text-[#16A878]">
            {formatMoney(summary.totalSavings, currency)}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Savings Rate</p>
          <p className="mt-1 font-mono-num text-lg font-bold text-[#172337] dark:text-white">
            {summary.savingsPercentage.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* Bar Chart + Line Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
            {reportMode === 'budgets' ? 'Budget Limit vs. Actual Spend' : 'Income & Expense Bar Comparison'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            {reportMode === 'budgets'
              ? 'Planned cap against actual recorded expenses'
              : `Aggregated cashflow (${reportMode} view)`}
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {reportMode === 'budgets' ? (
                <BarChart data={budgetPerf}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#64748b" />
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
                  <Bar dataKey="limit" name="Budget Limit" fill="#14243A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="spent" name="Spent" fill="#16A878" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : (
                <BarChart data={timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#64748b" />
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
              )}
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
            Net Savings Line Trajectory
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Period-over-period net savings momentum
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#64748b" />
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
                <Line
                  type="monotone"
                  dataKey="net"
                  name="Net Savings"
                  stroke="#16A878"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Pie Chart + Area Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
            {reportMode === 'income' ? 'Income Sources Distribution' : 'Expense Category Distribution'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Proportional breakdown by category
          </p>
          {categoryTotals.length === 0 ? (
            <div className="py-20 text-center text-xs text-slate-500">
              No {reportMode === 'income' ? 'income' : 'expense'} transactions available for breakdown.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryTotals}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={50}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {categoryTotals.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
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
              <div className="space-y-2">
                {categoryTotals.map((cat, idx) => (
                  <div key={cat.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                      />
                      {cat.name}
                    </span>
                    <span className="font-mono-num font-semibold text-[#172337] dark:text-white">
                      {formatMoney(cat.value, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
            Cumulative Cashflow Area
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Income vs. expense volume area comparison
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#64748b" />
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
                  dataKey="income"
                  name="Income"
                  stroke="#16A878"
                  fill="#16A878"
                  fillOpacity={0.2}
                />
                <Area
                  type="monotone"
                  dataKey="expenses"
                  name="Expenses"
                  stroke="#14243A"
                  fill="#14243A"
                  fillOpacity={0.2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
