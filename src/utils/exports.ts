import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Budget, CurrencyCode, SavingsGoal, Transaction } from '../types';
import { convertCurrency, formatMoney } from './currencies';
import { calculateBudgetStatus, calculateFinancialSummary } from './finance';

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportTransactionsToCsv(
  transactions: Transaction[],
  currency: CurrencyCode,
  filenamePrefix = 'pennywise-report'
) {
  const headers = [
    'Date',
    'Time',
    'Type',
    'Title',
    'Category',
    'Payment Method',
    'Amount',
    'Currency',
    `Converted (${currency})`,
    'Description',
  ];

  const rows = transactions.map((tx) => [
    tx.transactionDate,
    tx.transactionTime,
    tx.type,
    tx.title,
    tx.category,
    tx.paymentMethod,
    tx.amount,
    tx.currency,
    convertCurrency(tx.amount, tx.currency, currency),
    tx.description,
  ]);

  const csvContent =
    '\uFEFF' + [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportReportToExcel(
  transactions: Transaction[],
  budgets: Budget[],
  goals: SavingsGoal[],
  openingBalance: number,
  currency: CurrencyCode,
  filenamePrefix = 'pennywise-financial-report'
) {
  const summary = calculateFinancialSummary(transactions, openingBalance, currency);
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    { Metric: 'Total Balance', Amount: summary.totalBalance, Currency: currency },
    { Metric: 'Total Income', Amount: summary.totalIncome, Currency: currency },
    { Metric: 'Total Expenses', Amount: summary.totalExpenses, Currency: currency },
    { Metric: 'Total Savings', Amount: summary.totalSavings, Currency: currency },
    { Metric: 'Savings Rate (%)', Amount: summary.savingsPercentage, Currency: '%' },
    { Metric: 'Current Month Income', Amount: summary.monthlyIncome, Currency: currency },
    { Metric: 'Current Month Expenses', Amount: summary.monthlyExpenses, Currency: currency },
    { Metric: 'Average Daily Spending', Amount: summary.averageDailySpending, Currency: currency },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  const txRows = transactions.map((tx) => ({
    Date: tx.transactionDate,
    Time: tx.transactionTime,
    Type: tx.type,
    Title: tx.title,
    Category: tx.category,
    PaymentMethod: tx.paymentMethod,
    Amount: tx.amount,
    OriginalCurrency: tx.currency,
    ConvertedAmount: convertCurrency(tx.amount, tx.currency, currency),
    PrimaryCurrency: currency,
    Description: tx.description,
  }));
  const wsTx = XLSX.utils.json_to_sheet(txRows);
  XLSX.utils.book_append_sheet(wb, wsTx, 'Transactions');

  const budgetRows = budgets.map((b) => {
    const st = calculateBudgetStatus(b, transactions, currency);
    return {
      Category: b.category,
      Period: b.period,
      StartDate: b.startDate,
      EndDate: b.endDate,
      Limit: st.budgetAmount,
      Spent: st.spent,
      Remaining: st.remaining,
      UtilizationPercent: st.utilization,
      Status: st.status,
    };
  });
  const wsBudgets = XLSX.utils.json_to_sheet(budgetRows);
  XLSX.utils.book_append_sheet(wb, wsBudgets, 'Budgets');

  const goalRows = goals.map((g) => ({
    Goal: g.goalName,
    TargetAmount: g.targetAmount,
    SavedAmount: g.savedAmount,
    Currency: g.currency,
    TargetDate: g.targetDate,
    Status: g.status,
  }));
  const wsGoals = XLSX.utils.json_to_sheet(goalRows);
  XLSX.utils.book_append_sheet(wb, wsGoals, 'Savings Goals');

  XLSX.writeFile(wb, `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportReportToPdf(
  userName: string,
  transactions: Transaction[],
  budgets: Budget[],
  openingBalance: number,
  currency: CurrencyCode,
  periodLabel: string
) {
  const summary = calculateFinancialSummary(transactions, openingBalance, currency);
  const doc = new jsPDF();

  doc.setFillColor(20, 36, 58);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('PennyWise AI — Financial Report', 14, 15);
  doc.setFontSize(10);
  doc.text(
    `Account: ${userName}  ·  Period: ${periodLabel}  ·  Generated: ${new Date().toISOString().slice(0, 10)}`,
    14,
    24
  );

  doc.setTextColor(23, 35, 55);
  doc.setFontSize(12);
  doc.text('Executive Summary', 14, 44);

  autoTable(doc, {
    startY: 48,
    head: [['Metric', 'Value']],
    body: [
      ['Total Balance', formatMoney(summary.totalBalance, currency)],
      ['Total Income', formatMoney(summary.totalIncome, currency)],
      ['Total Expenses', formatMoney(summary.totalExpenses, currency)],
      ['Total Savings', `${formatMoney(summary.totalSavings, currency)} (${summary.savingsPercentage}%)`],
      ['Average Daily Spending (This Month)', formatMoney(summary.averageDailySpending, currency)],
    ],
    headStyles: { fillColor: [20, 36, 58] },
    styles: { fontSize: 9 },
  });

  const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 95;

  if (budgets.length > 0) {
    doc.setFontSize(12);
    doc.text('Budget Performance', 14, afterSummaryY + 12);
    autoTable(doc, {
      startY: afterSummaryY + 16,
      head: [['Category', 'Period', 'Limit', 'Spent', 'Remaining', 'Utilization']],
      body: budgets.map((b) => {
        const st = calculateBudgetStatus(b, transactions, currency);
        return [
          b.category,
          b.period,
          formatMoney(st.budgetAmount, currency),
          formatMoney(st.spent, currency),
          formatMoney(st.remaining, currency),
          `${st.utilization.toFixed(1)}%`,
        ];
      }),
      headStyles: { fillColor: [22, 168, 120] },
      styles: { fontSize: 9 },
    });
  }

  const afterBudgetsY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? afterSummaryY + 20;

  doc.setFontSize(12);
  doc.text(`Transactions (${transactions.length})`, 14, afterBudgetsY + 12);
  autoTable(doc, {
    startY: afterBudgetsY + 16,
    head: [['Date', 'Type', 'Title', 'Category', 'Method', 'Amount']],
    body: transactions.slice(0, 120).map((tx) => [
      tx.transactionDate,
      tx.type,
      tx.title,
      tx.category,
      tx.paymentMethod,
      formatMoney(convertCurrency(tx.amount, tx.currency, currency), currency),
    ]),
    headStyles: { fillColor: [20, 36, 58] },
    styles: { fontSize: 8 },
  });

  doc.save(`pennywise-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}
