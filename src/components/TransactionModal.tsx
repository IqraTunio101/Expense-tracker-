import React, { useEffect, useState } from 'react';
import { Camera, Loader2, Mic, Sparkles, Upload, X } from 'lucide-react';
import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  PaymentMethod,
  SUPPORTED_CURRENCIES,
  Transaction,
  TransactionType,
} from '../types';
import { api } from '../services/api';

interface TransactionModalProps {
  isOpen: boolean;
  defaultType?: TransactionType;
  defaultCurrency: CurrencyCode;
  editingTransaction?: Transaction | null;
  prefillData?: Partial<Omit<Transaction, 'id' | 'userId' | 'deletedAt' | 'createdAt' | 'updatedAt'>> | null;
  onClose: () => void;
  onSaved: (tx: Transaction, isEdit: boolean) => void;
  onOpenScanner?: () => void;
  onOpenVoice?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function TransactionModal({
  isOpen,
  defaultType = 'expense',
  defaultCurrency,
  editingTransaction,
  prefillData,
  onClose,
  onSaved,
  onOpenScanner,
  onOpenVoice,
  onNotify,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>(defaultType);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [category, setCategory] = useState<string>('Food');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [transactionDate, setTransactionDate] = useState(new Date().toISOString().slice(0, 10));
  const [transactionTime, setTransactionTime] = useState(new Date().toTimeString().slice(0, 5));
  const [description, setDescription] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<{
    category: string;
    reason: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAiSuggestion(null);
    if (editingTransaction) {
      setType(editingTransaction.type);
      setTitle(editingTransaction.title);
      setAmount(String(editingTransaction.amount));
      setCurrency(editingTransaction.currency);
      setCategory(editingTransaction.category);
      setPaymentMethod(editingTransaction.paymentMethod);
      setTransactionDate(editingTransaction.transactionDate);
      setTransactionTime(editingTransaction.transactionTime);
      setDescription(editingTransaction.description);
      setReceiptUrl(editingTransaction.receiptUrl);
    } else if (prefillData) {
      const nextType = prefillData.type || defaultType;
      setType(nextType);
      setTitle(prefillData.title || '');
      setAmount(prefillData.amount ? String(prefillData.amount) : '');
      setCurrency(prefillData.currency || defaultCurrency);
      setCategory(
        prefillData.category || (nextType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0])
      );
      setPaymentMethod(prefillData.paymentMethod || 'Cash');
      setTransactionDate(prefillData.transactionDate || new Date().toISOString().slice(0, 10));
      setTransactionTime(prefillData.transactionTime || new Date().toTimeString().slice(0, 5));
      setDescription(prefillData.description || '');
      setReceiptUrl(prefillData.receiptUrl || null);
    } else {
      setType(defaultType);
      setTitle('');
      setAmount('');
      setCurrency(defaultCurrency);
      setCategory(defaultType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]);
      setPaymentMethod('Cash');
      setTransactionDate(new Date().toISOString().slice(0, 10));
      setTransactionTime(new Date().toTimeString().slice(0, 5));
      setDescription('');
      setReceiptUrl(null);
    }
  }, [isOpen, editingTransaction, prefillData, defaultType, defaultCurrency]);

  if (!isOpen) return null;

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeSwitch = (nextType: TransactionType) => {
    setType(nextType);
    const list = nextType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!list.includes(category as never)) {
      setCategory(list[0]);
    }
    setAiSuggestion(null);
  };

  const handleSuggestCategory = async () => {
    if (!title.trim() && !description.trim()) {
      onNotify('error', 'Enter a title or description first so AI can suggest a category.');
      return;
    }
    setAiSuggesting(true);
    try {
      const res = await api.ai.categorize(title, description, type);
      setAiSuggestion({ category: res.category, reason: res.reason });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not get AI suggestion');
    } finally {
      setAiSuggesting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('error', 'Receipt image must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!title.trim()) {
      onNotify('error', 'Please enter a transaction title.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      onNotify('error', 'Amount must be greater than zero.');
      return;
    }

    setSaving(true);
    try {
      if (editingTransaction) {
        const res = await api.transactions.update(editingTransaction.id, {
          title: title.trim(),
          amount: numericAmount,
          currency,
          type,
          category,
          paymentMethod,
          description: description.trim(),
          transactionDate,
          transactionTime,
          receiptUrl,
        });
        onSaved(res.transaction, true);
      } else {
        const res = await api.transactions.create({
          title: title.trim(),
          amount: numericAmount,
          currency,
          type,
          category,
          paymentMethod,
          description: description.trim(),
          transactionDate,
          transactionTime,
          receiptUrl,
        });
        onSaved(res.transaction, false);
      }
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save transaction');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl my-auto">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <h3 className="font-display text-base font-bold text-[#14243A] dark:text-white">
            {editingTransaction ? 'Edit Transaction' : 'Record Transaction'}
          </h3>
          <div className="flex items-center gap-2">
            {!editingTransaction && onOpenScanner && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenScanner();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Scan Receipt</span>
              </button>
            )}
            {!editingTransaction && onOpenVoice && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenVoice();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Voice</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                type === 'expense'
                  ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                type === 'income'
                  ? 'bg-white dark:bg-slate-900 text-[#16A878] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Income
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {type === 'expense' ? 'Expense Title' : 'Income Source Title'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={type === 'expense' ? 'e.g., Supermarket groceries' : 'e.g., Monthly salary'}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16A878]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Amount & Currency
              </label>
              <div className="flex gap-1.5">
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  aria-label="Currency"
                  className="px-2 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16A878]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <button
                  type="button"
                  onClick={handleSuggestCategory}
                  disabled={aiSuggesting}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#16A878] hover:underline disabled:opacity-60"
                >
                  {aiSuggesting ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  <span>AI Suggest</span>
                </button>
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16A878]"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16A878]"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {aiSuggestion && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between gap-3">
              <div className="text-xs text-emerald-900 dark:text-emerald-200">
                Suggested category: <span className="font-semibold">{aiSuggestion.category}</span>
                <span className="text-emerald-700 dark:text-emerald-400"> · {aiSuggestion.reason}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCategory(aiSuggestion.category);
                  setAiSuggestion(null);
                }}
                className="px-2.5 py-1 text-xs font-semibold rounded-md bg-[#16A878] text-white whitespace-nowrap shrink-0"
              >
                Accept
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16A878]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Time
              </label>
              <input
                type="time"
                required
                value={transactionTime}
                onChange={(e) => setTransactionTime(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16A878]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description (Optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Bought groceries from supermarket, monthly utility bill, etc."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16A878]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Receipt Image (Optional)
            </label>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{receiptUrl ? 'Replace Receipt' : 'Attach Image'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {receiptUrl && (
                <div className="flex items-center gap-2">
                  <img
                    src={receiptUrl}
                    alt="Receipt preview"
                    className="w-9 h-9 rounded object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => setReceiptUrl(null)}
                    className="text-xs text-red-600 dark:text-red-400 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#14243A] hover:bg-[#1C3250] dark:bg-[#16A878] dark:hover:bg-[#13966A] text-white transition-colors disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingTransaction ? 'Save Changes' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
