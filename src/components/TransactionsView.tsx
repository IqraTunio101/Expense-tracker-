import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Edit2,
  Eye,
  Plus,
  Repeat,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  PaymentMethod,
  RecurringRule,
  Transaction,
  TransactionType,
} from '../types';
import { convertCurrency, formatMoney } from '../utils/currencies';
import { getActiveTransactions } from '../utils/finance';
import { api } from '../services/api';

interface TransactionsViewProps {
  transactions: Transaction[];
  recurringRules: RecurringRule[];
  currency: CurrencyCode;
  onAddNew: (type: TransactionType) => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (id: string) => void;
  onRecurringCreated: (rule: RecurringRule) => void;
  onRecurringRecorded: (tx: Transaction, rule: RecurringRule) => void;
  onRecurringDeleted: (id: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function TransactionsView({
  transactions,
  recurringRules,
  currency,
  onAddNew,
  onEdit,
  onDelete,
  onRecurringCreated,
  onRecurringRecorded,
  onRecurringDeleted,
  onNotify,
}: TransactionsViewProps) {
  const [segment, setSegment] = useState<'all' | 'expense' | 'income' | 'recurring'>('all');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'>('date-desc');
  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);

  // Recurring rule quick form
  const [recTitle, setRecTitle] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recType, setRecType] = useState<TransactionType>('expense');
  const [recCategory, setRecCategory] = useState('Bills');
  const [recMethod, setRecMethod] = useState<PaymentMethod>('Bank');
  const [recInterval, setRecInterval] = useState<'monthly' | 'weekly'>('monthly');
  const [recDate, setRecDate] = useState(new Date().toISOString().slice(0, 10));
  const [savingRule, setSavingRule] = useState(false);

  const active = useMemo(() => getActiveTransactions(transactions), [transactions]);
  const allCategories = useMemo(
    () => Array.from(new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES])),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return active
      .filter((tx) => {
        if (segment === 'expense' && tx.type !== 'expense') return false;
        if (segment === 'income' && tx.type !== 'income') return false;
        if (categoryFilter !== 'All' && tx.category !== categoryFilter) return false;
        if (dateFrom && tx.transactionDate < dateFrom) return false;
        if (dateTo && tx.transactionDate > dateTo) return false;
        if (q) {
          const hay = `${tx.title} ${tx.category} ${tx.paymentMethod} ${tx.description}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'date-desc') {
          return `${b.transactionDate}T${b.transactionTime}`.localeCompare(
            `${a.transactionDate}T${a.transactionTime}`
          );
        }
        if (sortBy === 'date-asc') {
          return `${a.transactionDate}T${a.transactionTime}`.localeCompare(
            `${b.transactionDate}T${b.transactionTime}`
          );
        }
        const amtA = convertCurrency(a.amount, a.currency, currency);
        const amtB = convertCurrency(b.amount, b.currency, currency);
        return sortBy === 'amount-desc' ? amtB - amtA : amtA - amtB;
      });
  }, [active, segment, categoryFilter, dateFrom, dateTo, search, sortBy, currency]);

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(recAmount);
    if (!recTitle.trim() || !Number.isFinite(amt) || amt <= 0) {
      onNotify('error', 'Enter a valid title and positive amount for the recurring item.');
      return;
    }
    setSavingRule(true);
    try {
      const res = await api.recurring.create({
        title: recTitle.trim(),
        amount: amt,
        currency,
        type: recType,
        category: recCategory,
        paymentMethod: recMethod,
        description: '',
        interval: recInterval,
        nextDueDate: recDate,
      });
      onRecurringCreated(res.recurringRule);
      setRecTitle('');
      setRecAmount('');
      onNotify('success', 'Recurring rule added.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create recurring rule');
    } finally {
      setSavingRule(false);
    }
  };

  const handleRecordRule = async (id: string) => {
    try {
      const res = await api.recurring.record(id);
      onRecurringRecorded(res.transaction, res.recurringRule);
      onNotify('success', `Recorded "${res.transaction.title}" and updated next due date.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record recurring transaction');
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await api.recurring.remove(id);
      onRecurringDeleted(id);
      onNotify('success', 'Recurring rule removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete rule');
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-fit">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'expense', label: 'Expenses' },
              { id: 'income', label: 'Income' },
              { id: 'recurring', label: `Recurring (${recurringRules.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSegment(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                segment === tab.id
                  ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onAddNew('expense')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14243A] text-white text-xs font-semibold hover:bg-[#1C3250] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Expense</span>
          </button>
          <button
            type="button"
            onClick={() => onAddNew('income')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16A878] text-white text-xs font-semibold hover:bg-[#13966A] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Income</span>
          </button>
        </div>
      </div>

      {segment === 'recurring' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateRule}
            className="lg:col-span-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit"
          >
            <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
              Add Recurring Item
            </h3>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setRecType('expense');
                  setRecCategory('Bills');
                }}
                className={`py-1.5 text-xs font-semibold rounded-md ${
                  recType === 'expense'
                    ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                Expense
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecType('income');
                  setRecCategory('Salary');
                }}
                className={`py-1.5 text-xs font-semibold rounded-md ${
                  recType === 'income'
                    ? 'bg-white dark:bg-slate-900 text-[#16A878] shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                Income
              </button>
            </div>
            <input
              type="text"
              required
              value={recTitle}
              onChange={(e) => setRecTitle(e.target.value)}
              placeholder="Title (e.g., Internet Bill, Apartment Rent)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={recAmount}
                onChange={(e) => setRecAmount(e.target.value)}
                placeholder="Amount"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <select
                value={recInterval}
                onChange={(e) => setRecInterval(e.target.value as 'monthly' | 'weekly')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={recCategory}
                onChange={(e) => setRecCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {(recType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={recMethod}
                onChange={(e) => setRecMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Next Due Date</label>
              <input
                type="date"
                value={recDate}
                onChange={(e) => setRecDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={savingRule}
              className="w-full py-2 rounded-lg bg-[#14243A] dark:bg-[#16A878] text-white text-xs font-semibold"
            >
              {savingRule ? 'Saving...' : 'Save Recurring Schedule'}
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
                Scheduled Recurring Transactions
              </h3>
            </div>
            {recurringRules.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No recurring schedules yet. Add monthly rent, subscriptions, or salary to record them in one click.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recurringRules.map((r) => (
                  <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#172337] dark:text-white">{r.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {r.category} · {r.interval} · Next due {r.nextDueDate}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono-num text-sm font-semibold ${
                          r.type === 'income' ? 'text-[#16A878]' : 'text-[#172337] dark:text-white'
                        }`}
                      >
                        {formatMoney(r.amount, r.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRecordRule(r.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#16A878] text-white text-xs font-semibold"
                      >
                        <Repeat className="w-3 h-3" />
                        <span>Record Now</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(r.id)}
                        aria-label="Delete recurring rule"
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Filter & Search Toolbar */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, category, notes..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="All">All Categories</option>
              {allCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Filter from date"
                className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <span className="text-slate-400 text-xs">–</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Filter to date"
                className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>

            <div className="relative">
              <ArrowDownUp className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="w-full pl-8 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="date-desc">Newest First</option>
                <option value="date-asc">Oldest First</option>
                <option value="amount-desc">Highest Amount</option>
                <option value="amount-asc">Lowest Amount</option>
              </select>
            </div>
          </div>

          {/* Transaction History Table */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  No matching transactions found
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Adjust your filters or add a new expense or income record.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-5 font-medium">Title & Notes</th>
                      <th className="py-3 px-4 font-medium">Category</th>
                      <th className="py-3 px-4 font-medium">Date & Time</th>
                      <th className="py-3 px-4 font-medium">Method</th>
                      <th className="py-3 px-4 font-medium text-right">Amount</th>
                      <th className="py-3 px-5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {filtered.map((tx) => {
                      const converted = convertCurrency(tx.amount, tx.currency, currency);
                      return (
                        <tr
                          key={tx.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-5">
                            <p className="font-medium text-[#172337] dark:text-white">{tx.title}</p>
                            {tx.description && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                                {tx.description}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {tx.type === 'income' ? 'Income' : 'Expense'} · {tx.category}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {tx.transactionDate} · {tx.transactionTime}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {tx.paymentMethod}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <span
                              className={`font-mono-num font-semibold ${
                                tx.type === 'income' ? 'text-[#16A878]' : 'text-[#172337] dark:text-white'
                              }`}
                            >
                              {tx.type === 'income' ? '+' : '-'}
                              {formatMoney(converted, currency)}
                            </span>
                            {tx.currency !== currency && (
                              <p className="text-[11px] font-mono-num text-slate-400">
                                Orig: {formatMoney(tx.amount, tx.currency)}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {tx.receiptUrl && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewReceipt(tx.receiptUrl)}
                                  aria-label="View receipt"
                                  className="p-1.5 rounded text-slate-500 hover:text-[#14243A] dark:hover:text-white"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onEdit(tx)}
                                aria-label="Edit transaction"
                                className="p-1.5 rounded text-slate-500 hover:text-[#16A878]"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDelete(tx.id)}
                                aria-label="Delete transaction"
                                className="p-1.5 rounded text-slate-500 hover:text-red-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {previewReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="bg-white dark:bg-[#0F172A] rounded-xl max-w-lg w-full overflow-hidden border border-slate-200 dark:border-slate-800">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold">Attached Receipt</span>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex justify-center bg-slate-50 dark:bg-slate-900">
              <img src={previewReceipt} alt="Attached receipt" className="max-h-[70vh] rounded object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
