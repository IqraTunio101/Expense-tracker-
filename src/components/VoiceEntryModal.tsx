import React, { useRef, useState } from 'react';
import { Check, Loader2, Mic, Square, X } from 'lucide-react';
import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  PaymentMethod,
  Transaction,
  VoiceParseResult,
} from '../types';
import { api } from '../services/api';

interface VoiceEntryModalProps {
  isOpen: boolean;
  defaultCurrency: CurrencyCode;
  onClose: () => void;
  onSaved: (tx: Transaction) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function VoiceEntryModal({
  isOpen,
  defaultCurrency,
  onClose,
  onSaved,
  onNotify,
}: VoiceEntryModalProps) {
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [parsed, setParsed] = useState<VoiceParseResult | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  if (!isOpen) return null;

  const startRecording = async () => {
    setParsed(null);
    // Try MediaRecorder -> Gemini Audio Transcription & Parsing
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          const reader = new FileReader();
          reader.onload = async () => {
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            const idx = dataUrl.indexOf(',');
            const base64 = idx !== -1 ? dataUrl.slice(idx + 1) : '';
            if (!base64) return;
            setParsing(true);
            try {
              const res = await api.ai.parseVoice({
                audioBase64: base64,
                mimeType: blob.type || 'audio/webm',
              });
              setTranscript(res.result.transcript);
              setParsed(res.result);
            } catch (err) {
              onNotify('error', err instanceof Error ? err.message : 'Voice parsing failed');
            } finally {
              setParsing(false);
            }
          };
          reader.readAsDataURL(blob);
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setRecording(true);
        return;
      } catch {
        onNotify('error', 'Microphone permission denied. You can also type or dictate into the command box below.');
      }
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleParseText = async () => {
    if (!transcript.trim()) {
      onNotify('error', 'Speak or enter a command like "Add 500 rupees food expense today."');
      return;
    }
    setParsing(true);
    try {
      const res = await api.ai.parseVoice({ transcript: transcript.trim() });
      setParsed(res.result);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not parse command');
    } finally {
      setParsing(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) return;
    if (parsed.amount <= 0) {
      onNotify('error', 'Please enter a valid positive amount.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.transactions.create({
        title: parsed.title,
        amount: parsed.amount,
        currency: defaultCurrency,
        type: parsed.type,
        category: parsed.category,
        paymentMethod: parsed.paymentMethod,
        description: parsed.description,
        transactionDate: parsed.transactionDate,
        transactionTime: new Date().toTimeString().slice(0, 5),
        receiptUrl: null,
      });
      onSaved(res.transaction);
      setTranscript('');
      setParsed(null);
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save voice transaction');
    } finally {
      setSaving(false);
    }
  };

  const closeAndReset = () => {
    if (recording) stopRecording();
    setTranscript('');
    setParsed(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl my-auto">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mic className="w-4 h-4 text-[#16A878]" />
            <h3 className="font-display text-base font-bold text-[#14243A] dark:text-white">
              Voice Expense Entry
            </h3>
          </div>
          <button
            type="button"
            onClick={closeAndReset}
            aria-label="Close voice entry"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-col items-center text-center p-5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={recording ? stopRecording : startRecording}
              className={`w-14 h-14 rounded-full flex items-center justify-center text-white transition-transform active:scale-95 ${
                recording ? 'bg-red-600' : 'bg-[#16A878] hover:bg-[#13966A]'
              }`}
              aria-label={recording ? 'Stop recording' : 'Start recording'}
            >
              {recording ? <Square className="w-5 h-5" /> : <Mic className="w-6 h-6" />}
            </button>
            <p className="mt-3 text-xs font-semibold text-[#14243A] dark:text-white">
              {recording ? 'Listening... Click to stop' : 'Tap microphone and speak'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Example: "Add 500 rupees food expense today" or "Received 45000 salary via bank"
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Spoken Transcript / Command</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder='e.g., "Add 500 rupees food expense today"'
                className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={handleParseText}
                disabled={parsing}
                className="px-4 py-2 rounded-lg bg-[#14243A] text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Parse'}
              </button>
            </div>
          </div>

          {parsed && (
            <form
              onSubmit={handleConfirm}
              className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800"
            >
              <p className="text-xs font-semibold text-[#16A878]">Confirm Parsed Transaction</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Type</label>
                  <select
                    value={parsed.type}
                    onChange={(e) =>
                      setParsed({
                        ...parsed,
                        type: e.target.value as 'expense' | 'income',
                        category:
                          e.target.value === 'income'
                            ? INCOME_CATEGORIES[0]
                            : EXPENSE_CATEGORIES[0],
                      })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Amount ({defaultCurrency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={parsed.amount}
                    onChange={(e) => setParsed({ ...parsed, amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={parsed.title}
                  onChange={(e) => setParsed({ ...parsed, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">Category</label>
                  <select
                    value={parsed.category}
                    onChange={(e) => setParsed({ ...parsed, category: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {(parsed.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Method</label>
                  <select
                    value={parsed.paymentMethod}
                    onChange={(e) =>
                      setParsed({ ...parsed, paymentMethod: e.target.value as PaymentMethod })
                    }
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Date</label>
                  <input
                    type="date"
                    value={parsed.transactionDate}
                    onChange={(e) => setParsed({ ...parsed, transactionDate: e.target.value })}
                    className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeAndReset}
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
                  <span>{saving ? 'Saving...' : 'Confirm & Save'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
