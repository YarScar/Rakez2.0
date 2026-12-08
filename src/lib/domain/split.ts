import type { Cents } from "./money";

/**
 * The 70-80% savings / 20-30% spending rule.
 * "Savings" includes the tax set-aside (the user does not pay utilities), so:
 *   spending budget = earnings x spendingPct   (everything you spend comes out of this)
 *   savings target  = earnings x savingsPct    (taxes first, the rest is real savings)
 */

export interface SplitTargets {
  savingsMin: number;
  savingsMax: number;
  /** The planning point inside the range, used for the "this month's plan" numbers. */
  savingsPlan: number;
}

export const DEFAULT_TARGETS: SplitTargets = { savingsMin: 0.7, savingsMax: 0.8, savingsPlan: 0.75 };

export type SpendStatus = "under" | "on-track" | "over";

export interface SplitInput {
  /** Take-home earnings: W-2 net pay plus gross 1099 receipts. */
  earnings: Cents;
  /** Tax set-aside required on the 1099 receipts. */
  taxSetAside: Cents;
  /** Actual spending in the period. */
  spent: Cents;
  targets?: SplitTargets;
}

export interface SplitResult {
  earnings: Cents;
  savingsTarget: Cents;
  savingsTargetMin: Cents;
  savingsTargetMax: Cents;
  taxSetAside: Cents;
  /** Savings left after taxes are covered (can be negative if taxes exceed the target). */
  freeSavings: Cents;
  spendingBudget: Cents;
  spendingBudgetMin: Cents;
  spendingBudgetMax: Cents;
  spent: Cents;
  /** Left of the planning budget (negative = over the plan, which can still be inside the range). */
  remainingToSpend: Cents;
  status: SpendStatus;
  /** Actual savings rate if you stop spending now: (earnings - spent) / earnings. */
  actualSavingsRate: number;
}

export function computeSplit(input: SplitInput): SplitResult {
  const t = input.targets ?? DEFAULT_TARGETS;
  const e = Math.max(0, input.earnings);
  const spendingBudget = Math.round(e * (1 - t.savingsPlan));
  const spendingBudgetMin = Math.round(e * (1 - t.savingsMax));
  const spendingBudgetMax = Math.round(e * (1 - t.savingsMin));
  const savingsTarget = Math.round(e * t.savingsPlan);

  let status: SpendStatus = "on-track";
  if (input.spent > spendingBudgetMax) status = "over";
  else if (input.spent < spendingBudgetMin) status = "under";

  return {
    earnings: e,
    savingsTarget,
    savingsTargetMin: Math.round(e * t.savingsMin),
    savingsTargetMax: Math.round(e * t.savingsMax),
    taxSetAside: input.taxSetAside,
    freeSavings: savingsTarget - input.taxSetAside,
    spendingBudget,
    spendingBudgetMin,
    spendingBudgetMax,
    spent: input.spent,
    remainingToSpend: spendingBudget - input.spent,
    status,
    actualSavingsRate: e === 0 ? 0 : (e - input.spent) / e,
  };
}
