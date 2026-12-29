import React, { useEffect, useMemo, useState } from "react";
import {
  CategoryScale,
  Chart as ChartJS,
  ChartData,
  ChartOptions,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { Line } from "react-chartjs-2";
import { useTheme } from "@/components/ThemeProvider";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatMoney, formatMoneyCompact } from "@/lib/format";
import { getMonthlyFreeCash, MonthContributionSummary } from "@/lib/goalPlanning";
import { parseMonthValue } from "./goalMath";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip);

const token = (name: string, alpha = 1): string => {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  return alpha === 1 ? `hsl(${value})` : `hsl(${value} / ${alpha})`;
};

/**
 * What the last twelve months added up to (income left after expenses,
 * cumulative) against the pace the plan needs.
 */
const GoalProgressChart: React.FC<{
  monthSummaries: MonthContributionSummary[];
  requiredMonthlyContribution: number;
}> = ({ monthSummaries, requiredMonthlyContribution }) => {
  const { t, locale } = useLanguage();
  const { resolvedTheme } = useTheme();
  // The theme class lands on <html> after this renders; re-read tokens once it has.
  const [themeClass, setThemeClass] = useState(() => document.documentElement.className);
  useEffect(() => {
    const observer = new MutationObserver(() => setThemeClass(document.documentElement.className));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const { data, options } = useMemo(() => {
    let running = 0;
    const saved = monthSummaries.map((summary) => {
      running += getMonthlyFreeCash(summary);
      return Math.round(running * 100) / 100;
    });
    const pace = monthSummaries.map((_, index) => Math.round(requiredMonthlyContribution * (index + 1) * 100) / 100);
    const labels = monthSummaries.map((summary) => {
      const date = parseMonthValue(summary.monthId);
      return date ? formatDate(date, "monthShort", locale) : summary.monthId;
    });
    const primary = token("primary");
    const muted = token("subtle-foreground");
    const grid = token("border");
    const font = { family: '"IBM Plex Sans", system-ui, sans-serif', size: 12 };

    const chartData: ChartData<"line", number[], string> = {
      labels,
      datasets: [
        {
          label: t("Saved"),
          data: saved,
          borderColor: primary,
          backgroundColor: token("primary", 0.08),
          fill: "origin",
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointBackgroundColor: primary,
          tension: 0.25,
        },
        {
          label: t("Needed pace"),
          data: pace,
          borderColor: muted,
          borderDash: [5, 4],
          borderWidth: 1.5,
          pointRadius: 0,
          pointHoverRadius: 3,
          pointBackgroundColor: muted,
          fill: false,
          tension: 0,
        },
      ],
    };

    const chartOptions: ChartOptions<"line"> = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: token("foreground"),
          titleColor: token("background"),
          bodyColor: token("background"),
          titleFont: font,
          bodyFont: font,
          padding: 8,
          displayColors: false,
          callbacks: {
            label: (context) => `${context.dataset.label}: ${formatMoney(context.parsed.y ?? 0, { cents: false })}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: grid },
          ticks: { color: muted, font, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
        },
        y: {
          grid: { color: grid },
          border: { display: false },
          ticks: { color: muted, font, maxTicksLimit: 4, callback: (value) => formatMoneyCompact(Number(value)) },
        },
      },
    };

    return { data: chartData, options: chartOptions };
    // The theme values re-read the colour tokens when the theme changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthSummaries, requiredMonthlyContribution, locale, t, resolvedTheme, themeClass]);

  return (
    <div className="h-44 sm:h-52">
      <Line
        key={`${resolvedTheme}-${themeClass}`}
        data={data}
        options={options}
        role="img"
        aria-label={t("Saved over the last 12 months compared with the needed pace")}
      />
    </div>
  );
};

export default GoalProgressChart;
