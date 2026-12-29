import * as React from "react"

import { cn } from "@/lib/utils"

export type ProgressTone = "primary" | "positive" | "caution" | "negative" | "inverse"

const fill: Record<ProgressTone, string> = {
  primary: "bg-primary",
  positive: "bg-positive",
  caution: "bg-caution",
  negative: "bg-negative",
  inverse: "bg-white",
}

/** Budget state from spend share: under 80% fine, 80–100% caution, over 100% negative. */
export const budgetTone = (spent: number, limit: number): ProgressTone => {
  if (limit <= 0) return spent > 0 ? "negative" : "positive"
  const share = spent / limit
  if (share > 1) return "negative"
  if (share >= 0.8) return "caution"
  return "positive"
}

interface ProgressBarProps {
  /** 0–100; values above 100 render full. */
  value: number
  tone?: ProgressTone
  /** Optional marker (0–100), e.g. how far through the month today is. */
  marker?: number
  label: string
  className?: string
  trackClassName?: string
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  tone = "primary",
  marker,
  label,
  className,
  trackClassName,
}) => {
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={cn("relative h-1.5 w-full rounded-full bg-surface-2", trackClassName, className)}
    >
      <span
        className={cn("absolute inset-y-0 left-0 rounded-full transition-[width] duration-300", fill[tone])}
        style={{ width: `${clamped}%` }}
      />
      {typeof marker === "number" && (
        <span
          aria-hidden="true"
          className="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-current"
          style={{ left: `${Math.max(0, Math.min(100, marker))}%` }}
        />
      )}
    </div>
  )
}
