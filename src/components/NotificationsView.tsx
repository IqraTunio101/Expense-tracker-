import React, { useState } from 'react';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { AppNotification, NotificationPreferences } from '../types';
import { api } from '../services/api';

interface NotificationsViewProps {
  notifications: AppNotification[];
  preferences: NotificationPreferences;
  onNotificationsChanged: () => void;
  onPreferencesUpdated: (prefs: NotificationPreferences) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function NotificationsView({
  notifications,
  preferences,
  onNotificationsChanged,
  onPreferencesUpdated,
  onNotify,
}: NotificationsViewProps) {
  const [scanning, setScanning] = useState(false);

  const handleMarkRead = async (id: string) => {
    try {
      await api.notifications.markRead(id);
      onNotificationsChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update notification');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.notifications.markAllRead();
      onNotificationsChanged();
      onNotify('success', 'All notifications marked as read.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to mark all read');
    }
  };

  const handleScanReminders = async () => {
    setScanning(true);
    try {
      const res = await api.notifications.scan();
      onNotificationsChanged();
      onNotify(
        'success',
        res.createdCount > 0
          ? `Generated ${res.createdCount} new reminder(s).`
          : 'No new reminders due right now.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Reminder scan failed');
    } finally {
      setScanning(false);
    }
  };

  const togglePref = async (key: keyof NotificationPreferences) => {
    const next = { ...preferences, [key]: !preferences[key] };
    try {
      const res = await api.settings.update({ notificationPreferences: next });
      onPreferencesUpdated(res.settings.notificationPreferences);
      onNotify('success', 'Notification preference saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save preference');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-8 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
              Alerts & Reminders
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Budget limits, upcoming bills, goal deadlines, and monthly summaries
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleScanReminders}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>Check Reminders</span>
            </button>
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14243A] dark:bg-[#16A878] text-white text-xs font-semibold"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark All Read</span>
            </button>
          </div>
        </div>

        {notifications.length === 0 ? (
          <div className="p-10 text-center">
            <Bell className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No notifications yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Alerts appear automatically when budgets cross 80% or recurring bills approach.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 flex items-start justify-between gap-4 ${
                  !n.isRead ? 'bg-emerald-50/40 dark:bg-emerald-950/15' : ''
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-[#172337] dark:text-white">{n.title}</h4>
                    {!n.isRead && (
                      <span className="text-[11px] font-semibold text-[#16A878]">· Unread</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {n.message}
                  </p>
                  <p className="mt-1.5 text-[11px] font-mono-num text-slate-400">
                    {n.createdAt.slice(0, 16).replace('T', ' ')}
                  </p>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <aside className="lg:col-span-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 h-fit space-y-4">
        <div>
          <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
            Notification Preferences
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Choose which alerts PennyWise AI tracks for you.
          </p>
        </div>

        {(
          [
            { key: 'budgetAlerts', label: 'Budget Limit Alerts (80% & 100%)' },
            { key: 'billReminders', label: 'Upcoming Bill Reminders' },
            { key: 'goalReminders', label: 'Saving Goal Deadline Alerts' },
            { key: 'recurringReminders', label: 'Recurring Expense Reminders' },
            { key: 'monthlySummary', label: 'Monthly Financial Summary' },
          ] as const
        ).map((item) => (
          <label
            key={item.key}
            className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800 last:border-0 cursor-pointer"
          >
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              {item.label}
            </span>
            <input
              type="checkbox"
              checked={preferences[item.key]}
              onChange={() => togglePref(item.key)}
              className="w-4 h-4 accent-[#16A878]"
            />
          </label>
        ))}
      </aside>
    </div>
  );
}
