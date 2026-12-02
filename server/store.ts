import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AppNotification,
  Budget,
  RecurringRule,
  SavingsContribution,
  SavingsGoal,
  Transaction,
  UserProfile,
  UserSettings,
} from '../src/types';

export interface StoredUser extends UserProfile {
  passwordHash: string;
  resetCodeHash?: string | null;
  resetCodeExpiresAt?: string | null;
}

export interface DatabaseSchema {
  users: StoredUser[];
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  savingsContributions: SavingsContribution[];
  notifications: AppNotification[];
  userSettings: UserSettings[];
  recurringRules: RecurringRule[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'pennywise-db.json');

const EMPTY_DB: DatabaseSchema = {
  users: [],
  transactions: [],
  budgets: [],
  savingsGoals: [],
  savingsContributions: [],
  notifications: [],
  userSettings: [],
  recurringRules: [],
};

let cache: DatabaseSchema | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function ensureDbLoaded(): DatabaseSchema {
  if (cache) return cache;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    cache = structuredClone(EMPTY_DB);
    fs.writeFileSync(DB_FILE, JSON.stringify(cache, null, 2), 'utf8');
    return cache;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    cache = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
      savingsGoals: Array.isArray(parsed.savingsGoals) ? parsed.savingsGoals : [],
      savingsContributions: Array.isArray(parsed.savingsContributions) ? parsed.savingsContributions : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      userSettings: Array.isArray(parsed.userSettings) ? parsed.userSettings : [],
      recurringRules: Array.isArray(parsed.recurringRules) ? parsed.recurringRules : [],
    };
  } catch {
    cache = structuredClone(EMPTY_DB);
  }
  return cache;
}

export function getDb(): DatabaseSchema {
  return ensureDbLoaded();
}

export async function mutateDb<T>(fn: (db: DatabaseSchema) => T | Promise<T>): Promise<T> {
  const db = ensureDbLoaded();
  const result = await fn(db);
  const snapshot = JSON.stringify(db, null, 2);
  writeQueue = writeQueue.then(async () => {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fs.promises.writeFile(tmpFile, snapshot, 'utf8');
    await fs.promises.rename(tmpFile, DB_FILE);
  });
  await writeQueue;
  return result;
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}
