import React, { useEffect, useMemo, useState } from "react";
import {
  CategoryScale,
  Chart as ChartJS,
  type ChartData,
  type ChartOptions,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { Line } from "react-chartjs-2";
import { i18nKey, useLanguage } from "@/lib/i18n";
import { formatDate, formatMoney, formatMoneyCompact, toDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SpendingProfile, cumulativeShares } from "@/lib/spendingProfile";
import { useTheme } from "../ThemeProvider";
import { Transaction } from "../../types/types";
import { PeriodRange } from "./period";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip);

export type PaceBaselineKind = "budget" | "previous";

export interface PaceBaseline {
  kind: PaceBaselineKind;
  /** The total the even pace line reaches at the end of the period. */
  amount: number;
}

interface PaceChartProps {
  range: PeriodRange;
  transactions: Transaction[];
  baseline: PaceBaseline | null;
  /** Personal rhythm for a month view: the pace line follows the usual weekly shape. */
  habit?: SpendingProfile | null;
  /** The running month's forecast: month spending by the end of each day from today. */
  forecast?: number[] | null;
}

const readToken = (name: string, alpha = 1): string => {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  return value ? `hsl(${value} / ${alpha})` : "transparent";
};

const readColors = () => ({
  primary: readToken("primary"),
  forecast: readToken("primary", 0.45),
  pace: readToken("subtle-foreground"),
  grid: readToken("border", 0.7),
  tick: readToken("subtle-foreground"),
  surface: readToken("surface"),
  border: readToken("border"),
  foreground: readToken("foreground"),
  muted: readToken("muted-foreground"),
  font: getComputedStyle(document.body).fontFamily,
});

/** Token colours, re-read after the theme class changes on <html>. */
const useChartColors = () => {
  const { resolvedTheme } = useTheme();
  const [colors, setColors] = useState(readColors);
  useEffect(() => {
    // The theme class is applied in the provider's effect, which runs after ours.
    const frame = requestAnimationFrame(() => setColors(readColors()));
    return () => cancelAnimationFrame(frame);
  }, [resolvedTheme]);
  return colors;
};

/** Short month names for the year axis, without the year that formatDate adds. */
const MONTH_TICKS = [
  i18nKey("Jan"),
  i18nKey("Feb"),
  i18nKey("Mar"),
  i18nKey("Apr"),
  i18nKey("May"),
  i18nKey("Jun"),
  i18nKey("Jul"),
  i18nKey("Aug"),
  i18nKey("Sep"),
  i18nKey("Oct"),
  i18nKey("Nov"),
  i18nKey("Dec"),
];

interface Bucket {
  date: Date;
  tick: string;
  title: string;
}

/** Cumulative spending against an even pace line: by day for months and ranges, by month for a year. */
const PaceChart: React.FC<PaceChartProps> = ({ range, transactions, baseline, habit = null, forecast: forecastPath = null }) => {
  const { t, locale } = useLanguage();
  const colors = useChartColors();

  const { buckets, actual, pace, forecast, gap } = useMemo(() => {
    const byMonth = range.type === "year";
    const list: Bucket[] = byMonth
      ? Array.from({ length: 12 }, (_, month) => {
          const date = new Date(range.start.getFullYear(), month, 1);
          return { date, tick: t(MONTH_TICKS[month]), title: formatDate(date, "month", locale) };
        })
      : Array.from({ length: range.dayCount }, (_, offset) => {
          const date = new Date(range.start.getFullYear(), range.start.getMonth(), range.start.getDate() + offset);
          return {
            date,
            tick: formatDate(date, range.type === "month" ? "dayShort" : "day", locale),
            title: formatDate(date, "weekdayDay", locale),
          };
        });

    const indexOf = (date: Date): number =>
      byMonth
        ? date.getMonth()
        : Math.round(
            (new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - range.start.getTime()) /
              86_400_000
          );

    const totals = new Array<number>(list.length).fill(0);
    transactions.forEach((entry) => {
      if (entry.type !== "Expense") return;
      const index = indexOf(toDate(entry.date));
      if (index >= 0 && index < totals.length) totals[index] += entry.amount;
    });

    const lastIndex = range.inProgress ? indexOf(range.cutoff) : list.length - 1;
    let running = 0;
    const cumulative = totals.map((value, index) => {
      running += value;
      return index <= lastIndex ? running : null;
    });
    const rhythm = habit && range.type === "month" ? habit : null;
    const shares = rhythm
      ? cumulativeShares(rhythm, list.map((bucket) => bucket.date))
      : list.map((_, index) => (index + 1) / list.length);
    const paceLine = baseline ? shares.map((share) => baseline.amount * share) : null;
    const lastActual = cumulative[lastIndex] ?? 0;
    const paceAtLast = paceLine ? paceLine[lastIndex] : null;

    // The forecast continues from what is spent so far to the end of the month.
    let forecastLine: (number | null)[] | null = null;
    if (forecastPath?.length && range.type === "month" && range.inProgress) {
      // On the last day there is no line to draw, only tonight's figure.
      const joins = lastIndex < list.length - 1;
      forecastLine = list.map((_, index) =>
        index < lastIndex ? null : joins && index === lastIndex ? lastActual : forecastPath[index - lastIndex] ?? null);
    }

    return {
      buckets: list,
      actual: cumulative,
      pace: paceLine,
      forecast: forecastLine,
      gap: paceAtLast === null ? null : lastActual - paceAtLast,
    };
  }, [baseline, forecastPath, habit, locale, range, t, transactions]);

  const spentLabel = t("Spent");
  const forecastLabel = t("Forecast");
  const forecastEnd = forecast ? forecast[forecast.length - 1] : null;
  const paceLabel =
    baseline?.kind === "budget"
      ? t("Budget pace")
      : range.type === "month"
        ? t("Last month’s pace")
        : range.type === "year"
          ? t("Last year’s pace")
          : t("Pace of the {count} days before", { count: range.dayCount });

  const data: ChartData<"line", (number | null)[], string> = {
    labels: buckets.map((bucket) => bucket.tick),
    datasets: [
      {
        label: spentLabel,
        data: actual,
        borderColor: colors.primary,
        backgroundColor: colors.primary,
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 4,
        cubicInterpolationMode: "monotone",
        spanGaps: false,
      },
      ...(pace
        ? [
            {
              label: paceLabel,
              data: pace,
              borderColor: colors.pace,
              backgroundColor: colors.pace,
              borderWidth: 1.5,
              borderDash: [4, 4],
              pointRadius: 0,
              pointHoverRadius: 0,
              tension: 0,
            },
          ]
        : []),
      ...(forecast
        ? [
            {
              label: forecastLabel,
              data: forecast,
              borderColor: colors.forecast,
              backgroundColor: colors.forecast,
              borderWidth: 2,
              borderDash: [2, 3],
              pointRadius: 0,
              pointHoverRadius: 4,
              tension: 0,
              spanGaps: false,
            },
          ]
        : []),
    ],
  };

  const font = { family: colors.font, size: 12 };
  const options: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: "index", intersect: false },
    layout: { padding: { top: 4, right: 4 } },
    scales: {
      x: {
        grid: { display: false },
        border: { color: colors.border },
        ticks: { color: colors.tick, font, maxRotation: 0, autoSkip: true, maxTicksLimit: range.type === "year" ? 6 : 5 },
      },
      y: {
        beginAtZero: true,
        grid: { color: colors.grid },
        border: { display: false },
        ticks: {
          color: colors.tick,
          font,
          maxTicksLimit: 4,
          callback: (value) => formatMoneyCompact(Number(value)),
        },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        titleColor: colors.foreground,
        bodyColor: colors.muted,
        titleFont: { ...font, weight: 600 },
        bodyFont: font,
        padding: 10,
        boxPadding: 4,
        usePointStyle: true,
        callbacks: {
          title: (items) => (items[0] ? buckets[items[0].dataIndex]?.title ?? "" : ""),
          label: (item) =>
            item.parsed.y === null ? "" : `${item.dataset.label}: ${formatMoney(item.parsed.y)}`,
        },
      },
    },
  };

  const totalSpent = actual.reduce<number>((last, value) => (value === null ? last : value), 0);

  return (
    <div className="rounded-lg border bg-surface p-3 sm:p-4">
      <div className="h-48">
        <Line
          data={data}
          options={options}
          role="img"
          aria-label={t("Cumulative spending chart, {amount} spent.", { amount: formatMoney(totalSpent) })}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-primary" />
          {spentLabel}
        </span>
        {baseline && (
          <span className="num inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="w-4 border-t-[1.5px] border-dashed border-subtle" />
            {paceLabel} · {formatMoney(baseline.amount, { cents: false })}
          </span>
        )}
        {forecastEnd !== null && (
          <span className="num inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="w-4 border-t-2 border-dotted border-primary/45" />
            {forecastLabel} · {formatMoney(forecastEnd, { cents: false })}
          </span>
        )}
        {gap !== null && Math.round(gap) !== 0 && (
          <span className={cn("num ml-auto font-medium", gap > 0 ? "text-negative" : "text-positive")}>
            {range.inProgress
              ? gap > 0
                ? t("{amount} above pace so far", { amount: formatMoney(gap, { cents: false }) })
                : t("{amount} below pace so far", { amount: formatMoney(-gap, { cents: false }) })
              : gap > 0
                ? t("Finished {amount} above pace", { amount: formatMoney(gap, { cents: false }) })
                : t("Finished {amount} below pace", { amount: formatMoney(-gap, { cents: false }) })}
          </span>
        )}
      </div>
    </div>
  );
};

export default PaceChart;
