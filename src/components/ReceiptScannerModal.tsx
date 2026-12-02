import React, { useState } from 'react';
import { Camera, Check, Loader2, Upload, X } from 'lucide-react';
import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  PaymentMethod,
  ReceiptScanResult,
  SUPPORTED_CURRENCIES,
  Transaction,
} from '../types';
import { api } from '../services/api';

interface ReceiptScannerModalProps {
  isOpen: boolean;
  defaultCurrency: CurrencyCode;
  onClose: () => void;
  onSaved: (tx: Transaction) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function ReceiptScannerModal({
  isOpen,
  defaultCurrency,
  onClose,
  onSaved,
  onNotify,
}: ReceiptScannerModalProps) {
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [extracted, setExtracted] = useState<ReceiptScanResult | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');

  if (!isOpen) return null;

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      onNotify('error', 'Please choose a receipt image smaller than 3 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setImagePreview(dataUrl);
      setExtracted(null);

      const match = /^data:(image\/[a-zA-Z+]+);base64,(.+)$/.exec(dataUrl);
      if (!match) {
        onNotify('error', 'Unsupported image format.');
        return;
      }

      setScanning(true);
      try {
        const res = await api.ai.scanReceipt(match[2], match[1]);
        setExtracted(res.result);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Receipt extraction failed');
      } finally {
        setScanning(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extracted) return;
    if (extracted.totalAmount <= 0) {
      onNotify('error', 'Please enter a valid positive total amount.');
      return;
    }
    setSaving(true);
    try {
      const itemText = extracted.items.length > 0 ? `Items: ${extracted.items.join(', ')}` : '';
      const desc = [itemText, extracted.notes].filter(Boolean).join(' · ');
      const res = await api.transactions.create({
        title: extracted.merchantName || 'Receipt Expense',
        amount: extracted.totalAmount,
        currency: extracted.currencyDetected || defaultCurrency,
        type: 'expense',
        category: extracted.suggestedCategory,
        paymentMethod,
        description: desc,
        transactionDate: extracted.date,
        transactionTime: extracted.time || '12:00',
        receiptUrl: imagePreview,
      });
      onSaved(res.transaction);
      setImagePreview(null);
      setExtracted(null);
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save scanned expense');
    } finally {
      setSaving(false);
    }
  };

  const resetAndClose = () => {
    setImagePreview(null);
    setExtracted(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl my-auto">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#16A878]" />
            <h3 className="font-display text-base font-bold text-[#14243A] dark:text-white">
              AI Receipt Scanner
            </h3>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close scanner"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {!imagePreview ? (
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 cursor-pointer hover:border-[#16A878] transition-colors text-center">
              <Upload className="w-8 h-8 text-[#16A878] mb-3" />
              <span className="text-sm font-semibold text-[#14243A] dark:text-white">
                Upload Receipt Photo
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Supports JPEG, PNG, or WebP. AI extracts merchant, date, items, total, and category for your review.
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileSelect}
                className="hidden"
              />
            </label>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-5 flex flex-col gap-3">
                <img
                  src={imagePreview}
                  alt="Uploaded receipt"
                  className="w-full max-h-72 object-contain rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                />
                <label className="text-center py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  Upload Different Image
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="md:col-span-7">
                {scanning ? (
                  <div className="h-full flex flex-col items-center justify-center py-12 text-center">
                    <Loader2 className="w-7 h-7 animate-spin text-[#16A878] mb-3" />
                    <p className="text-sm font-semibold text-[#14243A] dark:text-white">
                      Reading receipt details...
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Extracting merchant, date, items, and total amount.
                    </p>
                  </div>
                ) : extracted ? (
                  <form onSubmit={handleConfirmSave} className="space-y-3">
                    <p className="text-xs font-semibold text-[#16A878]">
                      Review & Confirm Extracted Details
                    </p>
                    <div>
                      <label className="block text-xs font-medium mb-1">Merchant</label>
                      <input
                        type="text"
                        required
                        value={extracted.merchantName}
                        onChange={(e) =>
                          setExtracted({ ...extracted, merchantName: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium mb-1">Total Amount</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={extracted.totalAmount}
                          onChange={(e) =>
                            setExtracted({ ...extracted, totalAmount: Number(e.target.value) })
                          }
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Currency</label>
                        <select
                          value={extracted.currencyDetected}
                          onChange={(e) =>
                            setExtracted({
                              ...extracted,
                              currencyDetected: e.target.value as CurrencyCode,
                            })
                          }
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {SUPPORTED_CURRENCIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium mb-1">Category</label>
                        <select
                          value={extracted.suggestedCategory}
                          onChange={(e) =>
                            setExtracted({
                              ...extracted,
                              suggestedCategory: e.target.value as typeof extracted.suggestedCategory,
                            })
                          }
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {EXPENSE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Payment Method</label>
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {PAYMENT_METHODS.map((pm) => (
                            <option key={pm} value={pm}>
                              {pm}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium mb-1">Date</label>
                        <input
                          type="date"
                          value={extracted.date}
                          onChange={(e) => setExtracted({ ...extracted, date: e.target.value })}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Time</label>
                        <input
                          type="time"
                          value={extracted.time}
                          onChange={(e) => setExtracted({ ...extracted, time: e.target.value })}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>

                    {extracted.items.length > 0 && (
                      <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 rounded-lg p-2.5">
                        <span className="font-semibold">Readable Items: </span>
                        {extracted.items.join(', ')}
                      </div>
                    )}

                    <div className="pt-2 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={resetAndClose}
                        className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#16A878] text-white inline-flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{saving ? 'Saving...' : 'Confirm & Save Expense'}</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="text-xs text-red-600">Could not extract receipt data. Try another photo.</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
