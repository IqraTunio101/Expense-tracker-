import { CurrencyCode } from '../types';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  rateToPKR: number; // Approximate conversion baseline to PKR for multi-currency totals
}

export const CURRENCY_MAP: Record<CurrencyCode, CurrencyMeta> = {
  PKR: { code: 'PKR', symbol: 'Rs.', name: 'Pakistani Rupee', rateToPKR: 1 },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', rateToPKR: 278.5 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', rateToPKR: 302.0 },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', rateToPKR: 353.0 },
  AED: { code: 'AED', symbol: 'AED', name: 'UAE Dirham', rateToPKR: 75.8 },
  SAR: { code: 'SAR', symbol: 'SAR', name: 'Saudi Riyal', rateToPKR: 74.2 },
};

export function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function convertCurrency(
  amount: number,
  from: CurrencyCode = 'PKR',
  to: CurrencyCode = 'PKR'
): number {
  if (!Number.isFinite(amount)) return 0;
  if (from === to) return roundMoney(amount);
  const fromMeta = CURRENCY_MAP[from] ?? CURRENCY_MAP.PKR;
  const toMeta = CURRENCY_MAP[to] ?? CURRENCY_MAP.PKR;
  const inPKR = amount * fromMeta.rateToPKR;
  return roundMoney(inPKR / toMeta.rateToPKR);
}

export function formatMoney(
  amount: number,
  currency: CurrencyCode = 'PKR',
  options?: { compact?: boolean; showSign?: boolean }
): string {
  const meta = CURRENCY_MAP[currency] ?? CURRENCY_MAP.PKR;
  const safe = roundMoney(amount);
  const absVal = Math.abs(safe);

  let formatted: string;
  if (options?.compact && absVal >= 1000) {
    formatted = new Intl.NumberFormat('en-US', {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(absVal);
  } else {
    const hasDecimals = Math.abs(absVal - Math.round(absVal)) > 0.001;
    formatted = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(absVal);
  }

  const sign = safe < 0 ? '-' : options?.showSign && safe > 0 ? '+' : '';
  const space = meta.symbol.length > 1 ? ' ' : '';
  return `${sign}${meta.symbol}${space}${formatted}`;
}
