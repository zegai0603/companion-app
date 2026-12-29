import React, { useMemo, useState } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricStrip } from "@/components/ui/metric-strip";
import { PageSection, PageStack } from "@/components/ui/page";
import { Ring } from "@/components/ui/ring";
import { SectionHeader } from "@/components/ui/section-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatMoney, formatMoneyCompact, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import ContributionSheet from "./goals/ContributionSheet";
import GoalProgressChart from "./goals/GoalProgressChart";
import GoalSettingsSheet from "./goals/GoalSettingsSheet";
import { useGoalHistory, usePrimaryGoal } from "./goals/goalData";
import { computeGoalPlan, parseMonthValue } from "./goals/goalMath";
import { Goal, Transaction } from "../types/types";

interface GoalsProps {
  monthlyTransactions: Transaction[];
  viewedDate: Date;
  previewGoals?: Goal[];
  isPreview: boolean;
}

/** One long-term goal: progress, this month's pace, the 12-month trend, and its settings. */
const Goals: React.FC<GoalsProps> = ({ monthlyTransactions, viewedDate, previewGoals, isPreview }) => {
  const { t, locale } = useLanguage();
  const toast = useToast();
  const { goal, isLoaded, saveGoal } = usePrimaryGoal(previewGoals, isPreview);
  const history = useGoalHistory(monthlyTransactions, viewedDate, isPreview);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isContributionOpen, setIsContributionOpen] = useState(false);

  const plan = useMemo(
    () => (goal ? computeGoalPlan(goal, monthlyTransactions, history, viewedDate) : null),
    [goal, history, monthlyTransactions, viewedDate]
  );

  const addContribution = async (amount: number) => {
    if (!goal) return;
    const previous = goal.currentAmount;
    await saveGoal({ currentAmount: Math.round((previous + amount) * 100) / 100, isManuallySet: true });
    toast({
      message: t("Added {amount} to {goal}", { amount: formatMoney(amount), goal: goal.name }),
      action: {
        label: t("Undo"),
        onAction: () =>
          void saveGoal({ currentAmount: previous }).catch((error) => {
            console.error("Could not undo contribution:", error);
            toast({ message: t("Could not save. Check your connection and try again."), tone: "negative" });
          }),
      },
    });
  };

  const settingsSheet = (
    <GoalSettingsSheet open={isSettingsOpen} onOpenChange={setIsSettingsOpen} goal={goal} onSave={saveGoal} />
  );

  if (!isLoaded) {
    return (
      <PageStack aria-busy="true">
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-52 w-full rounded-lg" />
      </PageStack>
    );
  }

  if (!goal || !plan) {
    return (
      <div className="rounded-lg border bg-surface">
        <EmptyState
          title={t("No goal yet")}
          description={t("Set a target and a deadline to see what to put aside each month.")}
          action={<Button onClick={() => setIsSettingsOpen(true)}>{t("Set a goal")}</Button>}
        />
        {settingsSheet}
      </div>
    );
  }

  const deadline = parseMonthValue(plan.targetDate);
  const deadlineLabel = deadline ? formatDate(deadline, "month", locale) : plan.targetDate;
  const saved = formatMoney(plan.currentAmount, { cents: false });
  const percent = plan.progressPercent;

  const pace = plan.isReached
    ? { tone: "text-positive", text: t("Goal reached.") }
    : plan.hasCurrentMonthShortfall
      ? {
          tone: "text-caution",
          text: t("Behind pace for {date}. Future months would need {amount} each.", {
            date: deadlineLabel,
            amount: formatMoney(plan.futureRequiredIfNoMoreSavedThisMonth, { cents: false }),
          }),
        }
      : { tone: "text-positive", text: t("On track for {date}.", { date: deadlineLabel }) };

  return (
    <PageStack>
      <section aria-labelledby="goal-name" className="rounded-lg border bg-surface p-4 sm:p-5">
        <div className="flex items-center gap-4">
          <Ring value={percent} size={84} label={t("{percent} of the goal saved", { percent: formatPercent(percent) })}>
            <span className="num text-base font-semibold">{formatPercent(percent, percent > 0 && percent < 10 ? 1 : 0)}</span>
          </Ring>
          <div className="min-w-0 flex-1">
            <h2 id="goal-name" className="truncate text-base font-medium text-muted-foreground">
              {goal.name}
            </h2>
            <p className={cn("num truncate font-semibold", saved.length > 8 ? "text-xl sm:text-display" : "text-display")}>
              {saved}
            </p>
            <p className="num text-sm text-muted-foreground">
              {t("of {target}", { target: formatMoney(plan.targetAmount, { cents: false }) })}
            </p>
          </div>
        </div>
        <p className={cn("num mt-3 text-sm font-medium", pace.tone)}>{pace.text}</p>
        <div className="mt-4 flex gap-2">
          <Button className="flex-1 sm:flex-none" onClick={() => setIsContributionOpen(true)}>
            <Plus />
            {t("Add contribution")}
          </Button>
          <Button variant="outline" onClick={() => setIsSettingsOpen(true)}>
            <SlidersHorizontal />
            {t("Goal settings")}
          </Button>
        </div>
      </section>

      <MetricStrip
        metrics={[
          {
            label: t("Saved this month"),
            value: formatMoney(plan.actualContributionThisMonth, { cents: false }),
            tone: plan.actualContributionThisMonth < 0 ? "negative" : plan.hasCurrentMonthShortfall ? "default" : "positive",
            hint: plan.contributionStillNeeded > 0
              ? t("{amount} to go", { amount: formatMoney(plan.contributionStillNeeded, { cents: false }) })
              : undefined,
          },
          {
            label: t("Monthly needed"),
            value: formatMoney(plan.requiredMonthlyContribution, { cents: false }),
            // The cash share is the rest of the monthly amount.
            hint: plan.investmentContribution > 0
              ? t("{amount} to stocks", { amount: formatMoneyCompact(plan.investmentContribution) })
              : undefined,
          },
          { label: t("Months left"), value: String(plan.monthsRemaining) },
        ]}
      />

      <PageSection aria-labelledby="goal-trend">
        <SectionHeader id="goal-trend" title={t("Last 12 months")} />
        <div className="rounded-lg border bg-surface p-4">
          <GoalProgressChart
            monthSummaries={plan.monthSummaries}
            requiredMonthlyContribution={plan.requiredMonthlyContribution}
          />
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-primary" />
              {t("Saved")}
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="w-4 border-t-[1.5px] border-dashed border-subtle" />
              {t("Needed pace")}
            </span>
          </div>
          <p className="mt-1 text-xs text-subtle">{t("Saved counts income left after spending each month.")}</p>
        </div>
      </PageSection>

      <ContributionSheet
        open={isContributionOpen}
        onOpenChange={setIsContributionOpen}
        goalName={goal.name}
        onSubmit={addContribution}
      />
      {settingsSheet}
    </PageStack>
  );
};

export default Goals;
