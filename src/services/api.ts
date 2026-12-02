import type {
  AppNotification,
  Budget,
  CurrencyCode,
  NotificationPreferences,
  ReceiptScanResult,
  RecurringRule,
  SavingsContribution,
  SavingsGoal,
  ThemeMode,
  Transaction,
  UserProfile,
  UserSettings,
  VoiceParseResult,
} from '../types';

let inMemoryToken: string | null = null;

export function setInMemoryToken(token: string | null) {
  inMemoryToken = token;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryToken && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${inMemoryToken}`;
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  auth: {
    me: () => request<{ user: UserProfile; settings: UserSettings }>('/api/auth/me'),
    login: async (email: string, password: string) => {
      const res = await request<{ user: UserProfile; settings: UserSettings; token: string }>(
        '/api/auth/login',
        { method: 'POST', body: JSON.stringify({ email, password }) }
      );
      setInMemoryToken(res.token);
      return res;
    },
    signup: async (payload: {
      name: string;
      email: string;
      password: string;
      currency: CurrencyCode;
      openingBalance: number;
    }) => {
      const res = await request<{ user: UserProfile; settings: UserSettings; token: string }>(
        '/api/auth/signup',
        { method: 'POST', body: JSON.stringify(payload) }
      );
      setInMemoryToken(res.token);
      return res;
    },
    logout: async () => {
      await request('/api/auth/logout', { method: 'POST' });
      setInMemoryToken(null);
    },
    forgotPassword: (email: string) =>
      request<{ ok: boolean; message: string; previewResetCode?: string }>(
        '/api/auth/forgot-password',
        { method: 'POST', body: JSON.stringify({ email }) }
      ),
    resetPassword: (email: string, code: string, newPassword: string) =>
      request<{ ok: boolean; message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code, newPassword }),
      }),
    updateProfile: (payload: Partial<Pick<UserProfile, 'name' | 'currency' | 'openingBalance' | 'profileImage'>>) =>
      request<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    exportAll: () => request<Record<string, unknown>>('/api/auth/export'),
    deleteAccount: async () => {
      await request('/api/auth/account', { method: 'DELETE' });
      setInMemoryToken(null);
    },
  },
  settings: {
    get: () => request<{ settings: UserSettings }>('/api/settings'),
    update: (payload: {
      theme?: ThemeMode;
      currency?: CurrencyCode;
      language?: string;
      notificationPreferences?: Partial<NotificationPreferences>;
    }) =>
      request<{ settings: UserSettings }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
  },
  transactions: {
    list: () => request<{ transactions: Transaction[] }>('/api/transactions'),
    create: (payload: Omit<Transaction, 'id' | 'userId' | 'deletedAt' | 'createdAt' | 'updatedAt'>) =>
      request<{ transaction: Transaction }>('/api/transactions', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (
      id: string,
      payload: Partial<Omit<Transaction, 'id' | 'userId' | 'deletedAt' | 'createdAt' | 'updatedAt'>>
    ) =>
      request<{ transaction: Transaction }>(`/api/transactions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) => request<{ ok: boolean }>(`/api/transactions/${id}`, { method: 'DELETE' }),
  },
  budgets: {
    list: () => request<{ budgets: Budget[] }>('/api/budgets'),
    create: (payload: Omit<Budget, 'id' | 'userId' | 'createdAt'>) =>
      request<{ budget: Budget }>('/api/budgets', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Partial<Omit<Budget, 'id' | 'userId' | 'createdAt'>>) =>
      request<{ budget: Budget }>(`/api/budgets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) => request<{ ok: boolean }>(`/api/budgets/${id}`, { method: 'DELETE' }),
  },
  goals: {
    list: () =>
      request<{ goals: SavingsGoal[]; contributions: SavingsContribution[] }>('/api/goals'),
    create: (payload: Omit<SavingsGoal, 'id' | 'userId' | 'status' | 'createdAt'>) =>
      request<{ goal: SavingsGoal }>('/api/goals', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    contribute: (id: string, payload: { amount: number; contributionDate: string; note: string }) =>
      request<{ goal: SavingsGoal; contribution: SavingsContribution }>(`/api/goals/${id}/contribute`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) => request<{ ok: boolean }>(`/api/goals/${id}`, { method: 'DELETE' }),
  },
  recurring: {
    list: () => request<{ recurringRules: RecurringRule[] }>('/api/recurring'),
    create: (payload: Omit<RecurringRule, 'id' | 'userId' | 'active' | 'createdAt'>) =>
      request<{ recurringRule: RecurringRule }>('/api/recurring', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    record: (id: string) =>
      request<{ transaction: Transaction; recurringRule: RecurringRule }>(`/api/recurring/${id}/record`, {
        method: 'POST',
      }),
    remove: (id: string) => request<{ ok: boolean }>(`/api/recurring/${id}`, { method: 'DELETE' }),
  },
  notifications: {
    list: () => request<{ notifications: AppNotification[] }>('/api/notifications'),
    markRead: (id: string) =>
      request<{ ok: boolean }>(`/api/notifications/${id}/read`, { method: 'PATCH' }),
    markAllRead: () => request<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' }),
    scan: () => request<{ createdCount: number }>('/api/notifications/scan', { method: 'POST' }),
  },
  ai: {
    askAssistant: (
      question: string,
      history: Array<{ role: 'user' | 'assistant'; content: string }>
    ) =>
      request<{ reply: string }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ question, history }),
      }),
    categorize: (title: string, description: string, type: 'expense' | 'income') =>
      request<{ category: string; confidence: number; reason: string }>('/api/ai/categorize', {
        method: 'POST',
        body: JSON.stringify({ title, description, type }),
      }),
    scanReceipt: (imageBase64: string, mimeType: string) =>
      request<{ result: ReceiptScanResult }>('/api/ai/scan-receipt', {
        method: 'POST',
        body: JSON.stringify({ imageBase64, mimeType }),
      }),
    parseVoice: (payload: { transcript?: string; audioBase64?: string; mimeType?: string }) =>
      request<{ result: VoiceParseResult }>('/api/ai/parse-voice', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },
};
