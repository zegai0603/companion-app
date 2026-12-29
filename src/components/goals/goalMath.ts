import { getMonthId } from "@/lib/format";
import {
  calculateRequiredMonthlyContribution,
  getDefaultTargetDate,
  getMonthlyFreeCash,
  getMonthsRemaining,
  MonthContributionSummary,
  summarizeMonth,
} from "@/lib/goalPlanning";
import { Goal, Transaction } from "../../types/types";
import { getHistoryMonthIds } from "./goalData";

/**
 * The goal plan, unchanged from the original planner: this month's goal
 * contribution is income minus expenses (free cash), and the required monthly
 * contribution grows the current balance at the expected return on the share
 * routed to stocks.
 */
export interface GoalPlan {
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  monthsRemaining: number;
  investmentAllocationPercent: number;
  requiredMonthlyContribution: number;
  investmentContribution: number;
  actualContributionThisMonth: number;
  contributionStillNeeded: number;
  hasCurrentMonthShortfall: boolean;
  futureRequiredIfNoMoreSavedThisMonth: number;
  progressPercent: number;
  isReached: boolean;
  monthSummaries: MonthContributionSummary[];
}

export const DEFAULT_EXPECTED_RETURN = 5;
export const DEFAULT_STOCK_SHARE = 40;

export const computeGoalPlan = (
  goal: Goal,
  monthlyTransactions: Transaction[],
  historyTransactions: Transaction[],
  viewedDate: Date
): GoalPlan => {
  const currentMonthId = getMonthId(viewedDate);
  const byMonth = new Map<string, Transaction[]>(getHistoryMonthIds(viewedDate).map((monthId) => [monthId, []]));
  historyTransactions.forEach((transaction) => {
    if (!transaction.date?.seconds) return;
    byMonth.get(getMonthId(new Date(transaction.date.seconds * 1000)))?.push(transaction);
  });
  byMonth.set(currentMonthId, monthlyTransactions);
  const monthSummaries = Array.from(byMonth.entries()).map(([monthId, entries]) => summarizeMonth(monthId, entries));
  const currentMonthSummary = summarizeMonth(currentMonthId, monthlyTransactions);

  const targetDate = goal.targetDate ?? getDefaultTargetDate();
  const investmentAllocationPercent = Math.min(Math.max(goal.investmentAllocationPercent ?? DEFAULT_STOCK_SHARE, 0), 100);
  const planInputs = {
    targetAmount: goal.targetAmount,
    currentAmount: goal.currentAmount,
    expectedAnnualReturn: goal.expectedAnnualReturn ?? DEFAULT_EXPECTED_RETURN,
    investmentAllocationPercent,
    monthsRemaining: getMonthsRemaining(viewedDate, targetDate),
  };

  const requiredMonthlyContribution = calculateRequiredMonthlyContribution(planInputs);
  const actualContributionThisMonth = getMonthlyFreeCash(currentMonthSummary);
  const investmentContribution = requiredMonthlyContribution * (investmentAllocationPercent / 100);
  const futureRequiredIfNoMoreSavedThisMonth = calculateRequiredMonthlyContribution({
    ...planInputs,
    currentAmount: planInputs.currentAmount + actualContributionThisMonth,
    monthsRemaining: Math.max(planInputs.monthsRemaining - 1, 1),
  });

  return {
    targetAmount: planInputs.targetAmount,
    currentAmount: planInputs.currentAmount,
    targetDate,
    monthsRemaining: planInputs.monthsRemaining,
    investmentAllocationPercent,
    requiredMonthlyContribution,
    investmentContribution,
    actualContributionThisMonth,
    contributionStillNeeded: Math.max(requiredMonthlyContribution - actualContributionThisMonth, 0),
    hasCurrentMonthShortfall: requiredMonthlyContribution - actualContributionThisMonth > 0,
    futureRequiredIfNoMoreSavedThisMonth,
    progressPercent:
      planInputs.targetAmount > 0 ? Math.min((planInputs.currentAmount / planInputs.targetAmount) * 100, 100) : 0,
    isReached: planInputs.targetAmount > 0 && planInputs.currentAmount >= planInputs.targetAmount,
    monthSummaries,
  };
};

/** "2031-12" → a Date on the first of that month. */
export const parseMonthValue = (value: string): Date | null => {
  const [year, month] = value.split("-").map(Number);
  return year && month ? new Date(year, month - 1, 1) : null;
};
