import React, { Component, ErrorInfo, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Bot,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppNotification,
  Budget,
  CurrencyCode,
  RecurringRule,
  SavingsContribution,
  SavingsGoal,
  SUPPORTED_CURRENCIES,
  ThemeMode,
  Transaction,
  TransactionType,
  UserProfile,
  UserSettings,
} from './types';
import { api } from './services/api';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { TransactionsView } from './components/TransactionsView';
import { BudgetsView } from './components/BudgetsView';
import { GoalsView } from './components/GoalsView';
import { AiAssistantView } from './components/AiAssistantView';
import { AnalyticsView } from './components/AnalyticsView';
import { NotificationsView } from './components/NotificationsView';
import { SettingsView } from './components/SettingsView';
import { TransactionModal } from './components/TransactionModal';
import { ReceiptScannerModal } from './components/ReceiptScannerModal';
import { VoiceEntryModal } from './components/VoiceEntryModal';
import { ToastContainer, ToastItem } from './components/Toast';

type NavTab =
  | 'dashboard'
  | 'transactions'
  | 'budgets'
  | 'goals'
  | 'assistant'
  | 'analytics'
  | 'notifications'
  | 'settings';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App error boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA] dark:bg-[#0B1220] p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center">
            <h2 className="font-display text-lg font-bold text-[#14243A] dark:text-white">
              Something went wrong
            </h2>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              {this.state.message || 'An unexpected interface error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 rounded-lg bg-[#14243A] text-white text-xs font-semibold"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <PennyWiseApp />
    </AppErrorBoundary>
  );
}

function PennyWiseApp() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('light');

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dataLoading, setDataLoading] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [contributions, setContributions] = useState<SavingsContribution[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txDefaultType, setTxDefaultType] = useState<TransactionType>('expense');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  const loadWorkspaceData = useCallback(async () => {
    setDataLoading(true);
    try {
      const [txRes, bdgRes, goalRes, notifRes, recRes] = await Promise.all([
        api.transactions.list(),
        api.budgets.list(),
        api.goals.list(),
        api.notifications.list(),
        api.recurring.list(),
      ]);
      setTransactions(txRes.transactions);
      setBudgets(bdgRes.budgets);
      setGoals(goalRes.goals);
      setContributions(goalRes.contributions);
      setNotifications(notifRes.notifications);
      setRecurringRules(recRes.recurringRules);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load financial records');
    } finally {
      setDataLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    let active = true;
    api.auth
      .me()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
        setSettings(res.settings);
        if (res.settings?.theme) setTheme(res.settings.theme);
        loadWorkspaceData();
      })
      .catch(() => {
        // Not logged in yet
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [loadWorkspaceData]);

  const handleToggleTheme = async () => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (user) {
      try {
        const res = await api.settings.update({ theme: nextTheme });
        setSettings(res.settings);
      } catch {
        // local toggle already applied
      }
    }
  };

  const handleCurrencyChange = async (nextCurrency: CurrencyCode) => {
    if (!user) return;
    try {
      const [profRes, setRes] = await Promise.all([
        api.auth.updateProfile({ currency: nextCurrency }),
        api.settings.update({ currency: nextCurrency }),
      ]);
      setUser(profRes.user);
      setSettings(setRes.settings);
      notify('success', `Display currency switched to ${nextCurrency}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not change currency');
    }
  };

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // clear client state anyway
    }
    setUser(null);
    setSettings(null);
    setTransactions([]);
    setBudgets([]);
    setGoals([]);
    setContributions([]);
    setNotifications([]);
    setRecurringRules([]);
    setActiveTab('dashboard');
  };

  const refreshNotifications = async () => {
    try {
      const res = await api.notifications.list();
      setNotifications(res.notifications);
    } catch {
      // ignore background error
    }
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA] dark:bg-[#0B1220]">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 rounded-full border-2 border-[#16A878] border-t-transparent animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Loading PennyWise AI...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthView
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onAuthenticated={(u, s) => {
            setUser(u);
            setSettings(s);
            if (s?.theme) setTheme(s.theme);
            loadWorkspaceData();
          }}
          onNotify={notify}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const currency = user.currency || 'PKR';

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
    { id: 'budgets', label: 'Budgets', icon: Wallet },
    { id: 'goals', label: 'Savings Goals', icon: Target },
    { id: 'assistant', label: 'AI Assistant', icon: Bot },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const activeNavMeta = navItems.find((n) => n.id === activeTab)!;

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-[#0B1220] text-[#172337] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#14243A] text-slate-100 border-r border-[#1E3352]">
        <div className="px-6 py-5 border-b border-white/10">
          <span className="font-display text-lg font-bold tracking-tight text-white">
            PennyWise AI
          </span>
          <p className="mt-0.5 text-[11px] text-slate-300">Personal Finance Ledger</p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#16A878] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="font-mono-num text-xs font-semibold px-1.5 py-0.5 rounded bg-white/15 text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="flex items-center gap-3">
            <img
              src={user.profileImage}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-white/20 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{user.name}</p>
              <p className="text-[11px] text-slate-300 truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-white/15 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
          <div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="font-display text-base sm:text-lg font-bold text-[#14243A] dark:text-white truncate">
                {activeNavMeta.label}
              </h1>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                aria-label="Display currency"
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setTxDefaultType('expense');
                  setTxModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16A878] hover:bg-[#13966A] text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Add Entry</span>
                <span className="sm:hidden">Add</span>
              </button>
            </div>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 px-4 sm:px-6 py-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              transactions={transactions}
              budgets={budgets}
              goals={goals}
              openingBalance={user.openingBalance || 0}
              currency={currency}
              loading={dataLoading}
              onQuickAdd={(type) => {
                setEditingTx(null);
                setTxDefaultType(type);
                setTxModalOpen(true);
              }}
              onOpenScanner={() => setScannerOpen(true)}
              onOpenVoice={() => setVoiceOpen(true)}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsView
              transactions={transactions}
              recurringRules={recurringRules}
              currency={currency}
              onAddNew={(type) => {
                setEditingTx(null);
                setTxDefaultType(type);
                setTxModalOpen(true);
              }}
              onEdit={(tx) => {
                setEditingTx(tx);
                setTxModalOpen(true);
              }}
              onDelete={async (id) => {
                try {
                  await api.transactions.remove(id);
                  setTransactions((prev) => prev.filter((t) => t.id !== id));
                  notify('success', 'Transaction deleted.');
                } catch (err) {
                  notify('error', err instanceof Error ? err.message : 'Delete failed');
                }
              }}
              onRecurringCreated={(rule) => setRecurringRules((prev) => [...prev, rule])}
              onRecurringRecorded={(tx, rule) => {
                setTransactions((prev) => [tx, ...prev]);
                setRecurringRules((prev) => prev.map((r) => (r.id === rule.id ? rule : r)));
                refreshNotifications();
              }}
              onRecurringDeleted={(id) =>
                setRecurringRules((prev) => prev.filter((r) => r.id !== id))
              }
              onNotify={notify}
            />
          )}

          {activeTab === 'budgets' && (
            <BudgetsView
              budgets={budgets}
              transactions={transactions}
              currency={currency}
              onCreated={(b) => {
                setBudgets((prev) => [...prev, b]);
                refreshNotifications();
              }}
              onDeleted={(id) => setBudgets((prev) => prev.filter((b) => b.id !== id))}
              onNotify={notify}
            />
          )}

          {activeTab === 'goals' && (
            <GoalsView
              goals={goals}
              contributions={contributions}
              currency={currency}
              onGoalCreated={(g) => {
                setGoals((prev) => [...prev, g]);
                api.goals.list().then((r) => setContributions(r.contributions)).catch(() => {});
              }}
              onGoalUpdated={(g, c) => {
                setGoals((prev) => prev.map((item) => (item.id === g.id ? g : item)));
                setContributions((prev) => [c, ...prev]);
                refreshNotifications();
              }}
              onGoalDeleted={(id) => {
                setGoals((prev) => prev.filter((g) => g.id !== id));
                setContributions((prev) => prev.filter((c) => c.goalId !== id));
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'assistant' && <AiAssistantView />}

          {activeTab === 'analytics' && (
            <AnalyticsView
              userName={user.name}
              transactions={transactions}
              budgets={budgets}
              goals={goals}
              openingBalance={user.openingBalance || 0}
              currency={currency}
              onNotify={notify}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              preferences={
                settings?.notificationPreferences || {
                  budgetAlerts: true,
                  billReminders: true,
                  goalReminders: true,
                  recurringReminders: true,
                  monthlySummary: true,
                }
              }
              onNotificationsChanged={refreshNotifications}
              onPreferencesUpdated={(prefs) =>
                setSettings((prev) => (prev ? { ...prev, notificationPreferences: prefs } : prev))
              }
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onUserUpdated={(u) => setUser(u)}
              onAccountDeleted={() => {
                setUser(null);
                setSettings(null);
                setTransactions([]);
                setBudgets([]);
                setGoals([]);
              }}
              onNotify={notify}
            />
          )}
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] py-3.5 px-4 sm:px-6 pb-20 lg:pb-3.5 text-center text-xs text-slate-500 dark:text-slate-400">
          <div className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1">
            <span>developed by i.q.r.a tech, a company by iqra nawab,</span>
            <a
              href="https://wa.me/923063473472"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Chat on WhatsApp +923063473472"
              className="inline-flex items-center gap-1.5 font-medium text-[#16A878] hover:underline"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="w-4 h-4 shrink-0"
              >
                <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.77 14.07c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.19-1.18-1.57-1.18-2.99 0-1.42.74-2.12 1.01-2.41.26-.29.58-.36.77-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.83 2.02.9 2.17.07.14.12.31.02.5-.1.19-.15.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.75 1.24 1.61 2 1.11.99 2.04 1.3 2.33 1.44.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.64-.14.26.1 1.68.79 1.97.94.29.14.48.22.55.34.07.12.07.7-.17 1.38z" />
              </svg>
              <span>whatsapp +923063473472</span>
            </a>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-[#0F172A] border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 h-14">
        {(
          [
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
            { id: 'transactions', label: 'Ledger', icon: ArrowLeftRight },
            { id: 'budgets', label: 'Budgets', icon: Wallet },
            { id: 'assistant', label: 'AI', icon: Bot },
            { id: 'analytics', label: 'Reports', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active
                  ? 'text-[#16A878]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Full Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 flex">
          <div className="w-72 bg-[#14243A] text-white h-full flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <span className="font-display text-base font-bold">PennyWise AI</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="p-1 text-slate-300"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="mt-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium ${
                        activeTab === item.id ? 'bg-[#16A878] text-white' : 'text-slate-200'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="text-xs font-mono-num px-1.5 py-0.5 rounded bg-white/15">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                handleLogout();
              }}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-white/15 text-xs font-semibold text-white"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Modals */}
      <TransactionModal
        isOpen={txModalOpen}
        defaultType={txDefaultType}
        defaultCurrency={currency}
        editingTransaction={editingTx}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        onSaved={(savedTx, isEdit) => {
          if (isEdit) {
            setTransactions((prev) => prev.map((t) => (t.id === savedTx.id ? savedTx : t)));
            notify('success', 'Transaction updated.');
          } else {
            setTransactions((prev) => [savedTx, ...prev]);
            notify('success', `${savedTx.type === 'income' ? 'Income' : 'Expense'} recorded.`);
          }
          refreshNotifications();
        }}
        onOpenScanner={() => setScannerOpen(true)}
        onOpenVoice={() => setVoiceOpen(true)}
        onNotify={notify}
      />

      <ReceiptScannerModal
        isOpen={scannerOpen}
        defaultCurrency={currency}
        onClose={() => setScannerOpen(false)}
        onSaved={(tx) => {
          setTransactions((prev) => [tx, ...prev]);
          notify('success', `Receipt expense "${tx.title}" saved.`);
          refreshNotifications();
        }}
        onNotify={notify}
      />

      <VoiceEntryModal
        isOpen={voiceOpen}
        defaultCurrency={currency}
        onClose={() => setVoiceOpen(false)}
        onSaved={(tx) => {
          setTransactions((prev) => [tx, ...prev]);
          notify('success', `Voice entry "${tx.title}" saved.`);
          refreshNotifications();
        }}
        onNotify={notify}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
      />
    </div>
  );
}
