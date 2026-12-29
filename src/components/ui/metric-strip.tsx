import * as React from "react"

import { cn } from "@/lib/utils"

export interface Metric {
  label: string
  value: React.ReactNode
  /** Semantic tone for the value only. */
  tone?: "default" | "positive" | "caution" | "negative"
  hint?: React.ReactNode
}

const toneClass: Record<NonNullable<Metric["tone"]>, string> = {
  default: "text-foreground",
  positive: "text-positive",
  caution: "text-caution",
  negative: "text-negative",
}

/**
 * One row of 2–4 label-over-value cells divided by thin rules. Replaces tile
 * grids: every screen opens with at most one strip, and each number appears once.
 */
export const MetricStrip: React.FC<{ metrics: Metric[]; className?: string }> = ({
  metrics,
  className,
}) => (
  <dl
    className={cn(
      "grid divide-x divide-border rounded-lg border bg-surface",
      metrics.length === 2 && "grid-cols-2",
      metrics.length === 3 && "grid-cols-3",
      metrics.length >= 4 && "grid-cols-2 divide-y sm:grid-cols-4 sm:divide-y-0 [&>*:nth-child(3)]:border-l-0 sm:[&>*:nth-child(3)]:border-l",
      className
    )}
  >
    {metrics.map((metric) => (
      <div key={metric.label} className="min-w-0 px-3 py-2.5">
        <dt className="truncate text-xs text-muted-foreground">{metric.label}</dt>
        <dd className={cn("num mt-0.5 truncate text-lg font-semibold", toneClass[metric.tone ?? "default"])}>
          {metric.value}
        </dd>
        {metric.hint && <dd className="break-words text-xs text-subtle">{metric.hint}</dd>}
      </div>
    ))}
  </dl>
)
