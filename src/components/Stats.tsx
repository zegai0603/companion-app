import React, { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricStrip } from "@/components/ui/metric-strip";
import { PageSection, PageStack } from "@/components/ui/page";
import { SectionHeader } from "@/components/ui/section-header";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useLanguage } from "@/lib/i18n";
import { formatMoney, formatPercent } from "@/lib/format";
import { usePreference } from "@/lib/preferences";
import { formatDateKey, parseDateKey } from "@/lib/tasks";
import type { SpendingProfile } from "@/lib/spendingProfile";
import type { MonthForecast } from "@/lib/spendingForecast";
import type { DailyLimitMode } from "./TodayView";
import PersonalNote from "./today/PersonalNote";
import PeriodControl from "./insights/PeriodControl";
import CategoryBreakdown, { CategoryTotal } from "./insights/CategoryBreakdown";
import PaceChart, { PaceBaseline } from "./insights/PaceChart";
import Drilldown, { DrilldownType } from "./insights/Drilldown";
import { buildLeadSentence } from "./insights/leadSentence";
import {
  PeriodType,
  buildRange,
  normalizePeriodType,
  spentUntil,
  sumByType,
  useInsightsData,
} from "./insights/period";
import { Transaction } from "../types/types";

interface StatsProps {
  todayDateKey: string;
  previewTransactions?: Transaction[];
  limitMode: DailyLimitMode;
  spendingProfile: SpendingProfile;
  /** This month's forecast, drawn on the current month's chart. */
  thisMonth: MonthForecast;
}

const parseInputDate = (value: string): Date | null =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseDateKey(value) : null;

/** Insights: one period story — outcome sentence, totals, where it went, pace, and the rows behind it. */
const Stats: React.FC<StatsProps> = ({ todayDateKey, previewTransactions, limitMode, spendingProfile, thisMonth }) => {
  const { t, locale } = useLanguage();
  const today = useMemo(() => parseDateKey(todayDateKey), [todayDateKey]);
  const currentMonth = useMemo(() => new Date(today.getFullYear(), today.getMonth(), 1), [today]);

  const [storedType, setStoredType] = usePreference<PeriodType>("insights-period", "month");
  const periodType = normalizePeriodType(storedType);
  const [anchor, setAnchor] = useState<Date>(currentMonth);
  const [customStart, setCustomStart] = useState(() => formatDateKey(currentMonth));
  const [customEnd, setCustomEnd] = useState(todayDateKey);
  const [reloadToken, setReloadToken] = useState(0);

  const [drillType, setDrillType] = useState<DrilldownType>("all");
  const [drillCategory, setDrillCategory] = useState<string | null>(null);
  const drilldownRef = useRef<HTMLDivElement>(null);

  const customStartDate = parseInputDate(customStart);
  const customEndDate = parseInputDate(customEnd);
  const customError =
    periodType !== "custom"
      ? null
      : !customStartDate || !customEndDate
        ? t("Choose a start and an end date.")
        : customStartDate > customEndDate
          ? t("Choose an end date on or after the start date.")
          : null;

  const range = useMemo(
    () => buildRange(periodType, anchor, customStartDate, customEndDate, today),
    // Dates are compared by value so the range only changes when the period does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [periodType, anchor.getTime(), customStart, customEnd, today.getTime()]
  );

  const data = useInsightsData(range, previewTransactions, reloadToken);

  const story = useMemo(() => {
    const current = data.current;
    const income = sumByType(current, "Income");
    const spent = sumByType(current, "Expense");
    const saved = sumByType(current, "Savings", "Investment");

    const byCategory = new Map<string, number>();
    current.forEach((entry) => {
      if (entry.type === "Expense") byCategory.set(entry.category, (byCategory.get(entry.category) ?? 0) + entry.amount);
    });
    const categories: CategoryTotal[] = [...byCategory.entries()]
      .filter(([, amount]) => amount > 0)
      .map(([category, amount]) => ({ category, amount, share: spent > 0 ? amount / spent : 0 }))
      .sort((first, second) => second.amount - first.amount);

    const previousTotal = sumByType(data.previous, "Expense");
    const previousToDate = range ? spentUntil(data.previous, range.previousCutoff) : 0;

    let baseline: PaceBaseline | null = null;
    if (data.budget) baseline = { kind: "budget", amount: data.budget };
    else if (previousTotal > 0) baseline = { kind: "previous", amount: previousTotal };

    return { income, spent, saved, categories, previousToDate, baseline };
  }, [data, range]);

  const handleTypeChange = (next: PeriodType) => {
    // Coming back from a year view never lands on a future month.
    if (next === "month" && anchor > currentMonth) setAnchor(currentMonth);
    setStoredType(next);
  };

  const handleCategorySelect = (category: string) => {
    if (drillCategory === category) {
      setDrillCategory(null);
      return;
    }
    setDrillCategory(category);
    setDrillType("spending");
    drilldownRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleDrillTypeChange = (next: DrilldownType) => {
    setDrillType(next);
    if (next !== "spending") setDrillCategory(null);
  };

  const isLoading = data.status === "loading";
  const isEmpty = data.status === "ready" && data.current.length === 0;

  // Personal shapes month views only; a year is plotted by month and a custom range has no budget.
  const showPersonal = limitMode === "personal" && periodType === "month";
  const savedShare = story.income > 0 ? (story.saved / story.income) * 100 : null;

  return (
    <PageStack>
      <PeriodControl
        type={periodType}
        onTypeChange={handleTypeChange}
        anchor={anchor}
        onAnchorChange={setAnchor}
        currentMonth={currentMonth}
        customStart={customStart}
        customEnd={customEnd}
        onCustomStartChange={setCustomStart}
        onCustomEndChange={setCustomEnd}
        customError={customError}
      />

      {data.status === "ready" && data.offlineGap && (
        <Banner tone="info">{t("Offline: some months aren't saved on this device yet.")}</Banner>
      )}

      {data.status === "error" ? (
        <Banner
          tone="negative"
          title={t("Could not load this period.")}
          action={
            <Button variant="outline" size="sm" onClick={() => setReloadToken((value) => value + 1)}>
              {t("Try again")}
            </Button>
          }
        >
          {t("Check your connection and try again.")}
        </Banner>
      ) : customError ? null : isLoading ? (
        <InsightsSkeleton />
      ) : isEmpty || !range ? (
        <div className="rounded-lg border bg-surface">
          <EmptyState
            title={t("Nothing logged in this period")}
            description={t("Pick another period, or log spending and income to see where your money goes.")}
          />
        </div>
      ) : (
        <>
          <p className="num text-lg font-medium text-foreground sm:text-xl">
            {buildLeadSentence({
              range,
              spent: story.spent,
              previousSpent: story.previousToDate,
              topCategory: story.categories[0]?.category ?? null,
              t,
              locale,
            })}
          </p>

          <MetricStrip
            metrics={[
              { label: t("Income"), value: formatMoney(story.income, { cents: false }), tone: story.income > 0 ? "positive" : "default" },
              { label: t("Spent"), value: formatMoney(story.spent, { cents: false }) },
              {
                label: t("Saved"),
                value: formatMoney(story.saved, { cents: false }),
                tone: story.saved > 0 ? "positive" : "default",
                hint: savedShare === null ? undefined : t("{percent} of income", { percent: formatPercent(savedShare) }),
              },
            ]}
          />

          {story.categories.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
              <PageSection aria-labelledby="insights-categories">
                <SectionHeader id="insights-categories" title={t("Where it went")} />
                <CategoryBreakdown
                  totals={story.categories}
                  selected={drillCategory}
                  onSelect={handleCategorySelect}
                />
              </PageSection>

              <PageSection aria-labelledby="insights-pace">
                <SectionHeader id="insights-pace" title={t("Spending pace")} />
                <PaceChart
                  range={range}
                  transactions={data.current}
                  baseline={story.baseline}
                  habit={showPersonal && spendingProfile.ready ? spendingProfile : null}
                  forecast={thisMonth.ready ? thisMonth.path : null}
                />
                {showPersonal && <PersonalNote profile={spendingProfile} className="text-xs" />}
              </PageSection>
            </div>
          )}

          <div ref={drilldownRef} className="scroll-mt-20">
          <PageSection aria-labelledby="insights-transactions">
            <SectionHeader id="insights-transactions" title={t("Transactions")} count={data.current.length} />
            <Drilldown
              transactions={data.current}
              type={drillType}
              onTypeChange={handleDrillTypeChange}
              category={drillCategory}
              onClearCategory={() => setDrillCategory(null)}
            />
          </PageSection>
          </div>
        </>
      )}
    </PageStack>
  );
};

const InsightsSkeleton: React.FC = () => (
  <>
    <span className="flex flex-col gap-2">
      <Skeleton className="h-5 w-11/12" />
      <Skeleton className="h-5 w-2/3" />
    </span>
    <Skeleton className="h-[62px] w-full rounded-lg" />
    <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
      <ListSkeleton rows={4} />
      <Skeleton className="h-60 w-full rounded-lg" />
    </div>
    <ListSkeleton rows={5} />
  </>
);

export default Stats;
