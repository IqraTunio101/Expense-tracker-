import React, { useState } from 'react';
import { Download, Moon, Sun, Trash2, Upload } from 'lucide-react';
import { CurrencyCode, SUPPORTED_CURRENCIES, ThemeMode, UserProfile } from '../types';
import { CURRENCY_MAP } from '../utils/currencies';
import { api } from '../services/api';

interface SettingsViewProps {
  user: UserProfile;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onAccountDeleted: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function SettingsView({
  user,
  theme,
  onToggleTheme,
  onUserUpdated,
  onAccountDeleted,
  onNotify,
}: SettingsViewProps) {
  const [name, setName] = useState(user.name);
  const [currency, setCurrency] = useState<CurrencyCode>(user.currency);
  const [openingBalance, setOpeningBalance] = useState(String(user.openingBalance || 0));
  const [profileImage, setProfileImage] = useState(user.profileImage);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('error', 'Profile image must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setProfileImage(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.auth.updateProfile({
        name: name.trim(),
        currency,
        openingBalance: Number(openingBalance) || 0,
        profileImage,
      });
      onUserUpdated(res.user);
      onNotify('success', 'Profile and currency settings updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = async () => {
    try {
      const data = await api.auth.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pennywise-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'Full account backup downloaded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await api.auth.deleteAccount();
      onAccountDeleted();
      onNotify('success', 'Your account and financial records have been deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete account');
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <form
        onSubmit={handleSaveProfile}
        className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
      >
        <div>
          <h3 className="font-display text-base font-bold text-[#14243A] dark:text-white">
            Profile & Currency Preferences
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Update your display name, profile photo, opening balance, and primary reporting currency.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <img
            src={profileImage}
            alt={user.name}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-slate-700"
          />
          <div className="space-y-1.5">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Profile Photo</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageUpload}
                className="hidden"
              />
            </label>
            <p className="text-[11px] text-slate-500">Account email: {user.email}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Primary Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c} ({CURRENCY_MAP[c].symbol})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Opening Balance</label>
            <input
              type="number"
              step="0.01"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-[#14243A] dark:bg-[#16A878] text-white text-xs font-semibold hover:opacity-90"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Appearance */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
            Appearance Theme
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Switch between crisp Light mode and high-contrast Dark mode.
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}</span>
        </button>
      </section>

      {/* Privacy & Data Ownership */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
            Data Export & Account Deletion
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Download a complete JSON copy of your records or permanently erase your account.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Full Data (JSON)</span>
          </button>

          {typeof window !== 'undefined' &&
            window.location.protocol !== 'file:' &&
            window.location.protocol !== 'content:' && (
              <a
                href={`${import.meta.env.BASE_URL}pennywise-ai-offline.html`}
                download="PennyWise-AI-Offline.html"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-xs font-semibold text-[#14243A] dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50"
              >
                <Download className="w-3.5 h-3.5 text-[#16A878]" />
                <span>Download Offline HTML</span>
              </a>
            )}

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 dark:border-red-900 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Account</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                Confirm Permanent Deletion
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
