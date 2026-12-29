import { Goal, Transaction } from "@/types/types";
import { getMonthId } from "./format";

export interface MonthContributionSummary {
  monthId: string;
  label: string;
  income: number;
  expenses: number;
  savings: number;
  investment: number;
}

export const PRIMARY_GOAL_ID = "primary";

export const getDefaultTargetDate = (referenceDate = new Date()): string => {
  const targetDate = new Date(referenceDate);
  targetDate.setFullYear(targetDate.getFullYear() + 5);
  targetDate.setMonth(11);
  return getMonthId(targetDate);
};

export const getMonthsRemaining = (
  startDate: Date,
  targetMonth: string
): number => {
  const [targetYear, targetMonthIndex] = targetMonth.split("-").map(Number);

  if (!targetYear || !targetMonthIndex) {
    return 1;
  }

  const startMonth = startDate.getFullYear() * 12 + startDate.getMonth();
  const endMonth = targetYear * 12 + targetMonthIndex - 1;
  return Math.max(1, endMonth - startMonth + 1);
};

export const calculateRequiredMonthlyContribution = ({
  targetAmount,
  currentAmount,
  monthsRemaining,
  expectedAnnualReturn,
  investmentAllocationPercent,
}: {
  targetAmount: number;
  currentAmount: number;
  monthsRemaining: number;
  expectedAnnualReturn: number;
  investmentAllocationPercent: number;
}): number => {
  const boundedAllocation = Math.min(
    Math.max(investmentAllocationPercent, 0),
    100
  );
  const monthlyReturn =
    (Math.max(expectedAnnualReturn, 0) / 100 / 12) * (boundedAllocation / 100);
  const futureValueOfCurrent =
    currentAmount * Math.pow(1 + monthlyReturn, monthsRemaining);
  const remainingGap = targetAmount - futureValueOfCurrent;

  if (remainingGap <= 0) {
    return 0;
  }

  if (monthlyReturn === 0) {
    return remainingGap / monthsRemaining;
  }

  const annuityFactor =
    (Math.pow(1 + monthlyReturn, monthsRemaining) - 1) / monthlyReturn;
  return remainingGap / annuityFactor;
};

export const summarizeMonth = (
  monthId: string,
  transactions: Transaction[]
): MonthContributionSummary => {
  const [year, month] = monthId.split("-").map(Number);
  const label = new Date(year, month - 1, 1).toLocaleString("default", {
    month: "short",
    year: "2-digit",
  });

  return transactions.reduce(
    (summary, transaction) => {
      if (transaction.type === "Income") summary.income += transaction.amount;
      if (transaction.type === "Expense") summary.expenses += transaction.amount;
      return summary;
    },
    { monthId, label, income: 0, expenses: 0, savings: 0, investment: 0 }
  );
};

export const getMonthlyFreeCash = (
  summary: MonthContributionSummary
): number => summary.income - summary.expenses;

export const choosePrimaryGoal = (goals: Goal[]): Goal | null => {
  if (goals.length === 0) return null;

  return (
    goals.find((goal) => goal.id === PRIMARY_GOAL_ID) ??
    [...goals].sort((a, b) => b.targetAmount - a.targetAmount)[0]
  );
};
