import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { Budget, BudgetPeriod, CurrencyCode, EXPENSE_CATEGORIES, Transaction } from '../types';
import { formatMoney } from '../utils/currencies';
import { calculateBudgetStatus } from '../utils/finance';
import { api } from '../services/api';

interface BudgetsViewProps {
  budgets: Budget[];
  transactions: Transaction[];
  currency: CurrencyCode;
  onCreated: (budget: Budget) => void;
  onDeleted: (id: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function BudgetsView({
  budgets,
  transactions,
  currency,
  onCreated,
  onDeleted,
  onNotify,
}: BudgetsViewProps) {
  const now = new Date();
  const defaultMonthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const defaultMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);

  const [category, setCategory] = useState<string>('Food');
  const [amount, setAmount] = useState('');
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  const [startDate, setStartDate] = useState(defaultMonthStart);
  const [endDate, setEndDate] = useState(defaultMonthEnd);
  const [saving, setSaving] = useState(false);

  const statuses = useMemo(
    () => budgets.map((b) => calculateBudgetStatus(b, transactions, currency)),
    [budgets, transactions, currency]
  );

  const handlePeriodChange = (nextPeriod: BudgetPeriod) => {
    setPeriod(nextPeriod);
    const today = new Date();
    if (nextPeriod === 'weekly') {
      const start = new Date(today.getTime() - today.getDay() * 86400000);
      const end = new Date(start.getTime() + 6 * 86400000);
      setStartDate(start.toISOString().slice(0, 10));
      setEndDate(end.toISOString().slice(0, 10));
    } else {
      setStartDate(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`);
      setEndDate(new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().slice(0, 10));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      onNotify('error', 'Budget limit must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.budgets.create({
        category,
        amount: numericAmount,
        currency,
        period,
        startDate,
        endDate,
      });
      onCreated(res.budget);
      setAmount('');
      onNotify('success', `${res.budget.category} ${res.budget.period} budget created.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create budget');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.budgets.remove(id);
      onDeleted(id);
      onNotify('success', 'Budget deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete budget');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleCreate}
        className="lg:col-span-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
      >
        <div>
          <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
            Create Smart Budget
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Set weekly or monthly spending limits with automatic alerts at 80% and 100%.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Scope / Category
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="Overall">Overall Monthly/Weekly Cap</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Period
            </label>
            <select
              value={period}
              onChange={(e) => handlePeriodChange(e.target.value as BudgetPeriod)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="monthly">Monthly</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Limit ({currency})
            </label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="10000"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Start Date
            </label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              End Date
            </label>
            <input
              type="date"
              required
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 px-4 rounded-lg bg-[#14243A] hover:bg-[#1C3250] dark:bg-[#16A878] dark:hover:bg-[#13966A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{saving ? 'Creating...' : 'Create Budget'}</span>
        </button>
      </form>

      <div className="lg:col-span-8 space-y-4">
        {statuses.length === 0 ? (
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
            <h3 className="font-display text-base font-bold text-[#14243A] dark:text-white">
              No active budgets
            </h3>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Create a category budget such as Food or Transportation to track remaining allowance and utilization automatically.
            </p>
          </div>
        ) : (
          statuses.map(({ budget, budgetAmount, spent, remaining, utilization, status }) => {
            const clampedBar = Math.min(100, Math.max(0, utilization));
            const barColor =
              status === 'exceeded'
                ? 'bg-red-600'
                : status === 'warning'
                ? 'bg-amber-500'
                : 'bg-[#16A878]';

            return (
              <div
                key={budget.id}
                className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-display text-base font-bold text-[#14243A] dark:text-white">
                        {budget.category} Budget
                      </h4>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {budget.period} · {budget.startDate} to {budget.endDate}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs font-medium">
                      {status === 'exceeded' ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                          <span className="text-red-600 dark:text-red-400">Over Budget</span>
                        </>
                      ) : status === 'warning' ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span className="text-amber-600 dark:text-amber-400">Approaching Limit</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#16A878]" />
                          <span className="text-[#16A878]">On Track</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-sm font-bold text-[#14243A] dark:text-white">
                      {utilization.toFixed(1)}% used
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(budget.id)}
                      aria-label="Delete budget"
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${barColor}`}
                    style={{ width: `${clampedBar}%` }}
                  />
                </div>

                <div className="mt-4 grid grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Budget Limit</span>
                    <p className="mt-0.5 font-mono-num text-sm font-semibold text-[#172337] dark:text-white">
                      {formatMoney(budgetAmount, currency)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Spent</span>
                    <p className="mt-0.5 font-mono-num text-sm font-semibold text-[#172337] dark:text-white">
                      {formatMoney(spent, currency)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Remaining</span>
                    <p
                      className={`mt-0.5 font-mono-num text-sm font-semibold ${
                        remaining < 0 ? 'text-red-600 dark:text-red-400' : 'text-[#16A878]'
                      }`}
                    >
                      {formatMoney(remaining, currency)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
