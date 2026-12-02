import React, { useState } from 'react';
import { CheckCircle2, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { CurrencyCode, SavingsContribution, SavingsGoal } from '../types';
import { convertCurrency, formatMoney } from '../utils/currencies';
import { calculateGoalProgress } from '../utils/finance';
import { api } from '../services/api';

interface GoalsViewProps {
  goals: SavingsGoal[];
  contributions: SavingsContribution[];
  currency: CurrencyCode;
  onGoalCreated: (goal: SavingsGoal) => void;
  onGoalUpdated: (goal: SavingsGoal, contribution: SavingsContribution) => void;
  onGoalDeleted: (id: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function GoalsView({
  goals,
  contributions,
  currency,
  onGoalCreated,
  onGoalUpdated,
  onGoalDeleted,
  onNotify,
}: GoalsViewProps) {
  const [goalName, setGoalName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [initialSaved, setInitialSaved] = useState('0');
  const [targetDate, setTargetDate] = useState(
    new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
  );
  const [creating, setCreating] = useState(false);

  const [contributingGoal, setContributingGoal] = useState<SavingsGoal | null>(null);
  const [contribAmount, setContribAmount] = useState('');
  const [contribNote, setContribNote] = useState('');
  const [contribDate, setContribDate] = useState(new Date().toISOString().slice(0, 10));
  const [contributing, setContributing] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = Number(targetAmount);
    const savedNum = Number(initialSaved) || 0;
    if (!goalName.trim() || !Number.isFinite(targetNum) || targetNum <= 0) {
      onNotify('error', 'Enter a goal name and positive target amount.');
      return;
    }
    setCreating(true);
    try {
      const res = await api.goals.create({
        goalName: goalName.trim(),
        targetAmount: targetNum,
        savedAmount: Math.max(0, savedNum),
        currency,
        targetDate,
      });
      onGoalCreated(res.goal);
      setGoalName('');
      setTargetAmount('');
      setInitialSaved('0');
      onNotify('success', `Savings goal "${res.goal.goalName}" created.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create goal');
    } finally {
      setCreating(false);
    }
  };

  const handleContribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contributingGoal) return;
    const amt = Number(contribAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onNotify('error', 'Enter a positive contribution amount.');
      return;
    }
    setContributing(true);
    try {
      const res = await api.goals.contribute(contributingGoal.id, {
        amount: amt,
        contributionDate: contribDate,
        note: contribNote.trim() || 'Savings contribution',
      });
      onGoalUpdated(res.goal, res.contribution);
      setContributingGoal(null);
      setContribAmount('');
      setContribNote('');
      onNotify('success', `Added contribution to "${res.goal.goalName}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not add contribution');
    } finally {
      setContributing(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.goals.remove(id);
      onGoalDeleted(id);
      onNotify('success', 'Savings goal deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete goal');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
        >
          <div>
            <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
              New Savings Goal
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Track dedicated milestones like a laptop, university fees, or emergency fund.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Goal Name
            </label>
            <input
              type="text"
              required
              value={goalName}
              onChange={(e) => setGoalName(e.target.value)}
              placeholder="e.g., Emergency Fund"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Target ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="100000"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Already Saved
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={initialSaved}
                onChange={(e) => setInitialSaved(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Target Date
            </label>
            <input
              type="date"
              required
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full py-2.5 px-4 rounded-lg bg-[#16A878] hover:bg-[#13966A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{creating ? 'Saving...' : 'Create Savings Goal'}</span>
          </button>
        </form>

        <div className="lg:col-span-8 space-y-4">
          {goals.length === 0 ? (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
              <PiggyBank className="w-8 h-8 text-[#16A878] mx-auto mb-3" />
              <h3 className="font-display text-base font-bold text-[#14243A] dark:text-white">
                No savings goals yet
              </h3>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Create your first financial target on the left to start tracking deposits and completion milestones.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {goals.map((g) => {
                const { target, saved, remaining, percentage } = calculateGoalProgress(g, currency);
                return (
                  <div
                    key={g.id}
                    className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-display text-base font-bold text-[#14243A] dark:text-white">
                            {g.goalName}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Target date {g.targetDate} ·{' '}
                            {g.status === 'completed' ? 'Completed' : 'In Progress'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDelete(g.id)}
                          aria-label="Delete goal"
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="mt-4 flex items-baseline justify-between">
                        <span className="font-mono-num text-lg font-bold text-[#16A878]">
                          {formatMoney(saved, currency)}
                        </span>
                        <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                          of {formatMoney(target, currency)} ({percentage.toFixed(0)}%)
                        </span>
                      </div>

                      <div className="mt-2 h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#16A878] transition-all"
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {remaining > 0 ? `${formatMoney(remaining, currency)} left` : 'Goal reached'}
                      </span>
                      {g.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#16A878]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Completed
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setContributingGoal(g);
                            setContribAmount('');
                            setContribNote('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#14243A] dark:bg-[#16A878] text-white text-xs font-semibold hover:opacity-90"
                        >
                          Add Deposit
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Saving Contributions History */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-bold text-[#14243A] dark:text-white">
            Saving History
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All goal deposits (tracked separately without duplicating income or expense totals)
          </p>
        </div>
        {contributions.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">No savings contributions recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5 font-medium">Goal</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Note</th>
                  <th className="py-3 px-5 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {contributions.map((c) => {
                  const goal = goals.find((g) => g.id === c.goalId);
                  return (
                    <tr key={c.id}>
                      <td className="py-3 px-5 font-medium text-[#172337] dark:text-white">
                        {goal?.goalName || 'Deleted Goal'}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono-num text-slate-500 dark:text-slate-400">
                        {c.contributionDate}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{c.note}</td>
                      <td className="py-3 px-5 text-right font-mono-num font-semibold text-[#16A878]">
                        +{formatMoney(convertCurrency(c.amount, c.currency, currency), currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {contributingGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleContribute}
            className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="font-display text-base font-bold text-[#14243A] dark:text-white">
              Contribute to {contributingGoal.goalName}
            </h3>
            <div>
              <label className="block text-xs font-medium mb-1">
                Amount ({contributingGoal.currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={contribAmount}
                onChange={(e) => setContribAmount(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input
                type="date"
                required
                value={contribDate}
                onChange={(e) => setContribDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Note</label>
              <input
                type="text"
                value={contribNote}
                onChange={(e) => setContribNote(e.target.value)}
                placeholder="Monthly allocation"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setContributingGoal(null)}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={contributing}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#16A878] text-white"
              >
                {contributing ? 'Saving...' : 'Confirm Deposit'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
