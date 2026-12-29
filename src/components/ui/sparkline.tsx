import * as React from "react"

import { cn } from "@/lib/utils"

export interface SparkBar {
  key: string
  value: number
  label: string
  /** This day's own limit; when bars carry one the line steps from day to day. */
  limit?: number
}

/**
 * Small daily bars with an optional limit line, flat or stepped per day.
 * The last bar is highlighted.
 * Pure SVG so Today never loads a chart library.
 */
export const Sparkline: React.FC<{
  bars: SparkBar[]
  limit?: number
  label: string
  className?: string
  /** Colour classes for bars; the hero uses white on texture. */
  barClassName?: string
  activeClassName?: string
  limitClassName?: string
}> = ({
  bars,
  limit,
  label,
  className,
  barClassName = "fill-foreground/20",
  activeClassName = "fill-primary",
  limitClassName = "stroke-foreground/40",
}) => {
  const width = 100
  const height = 36
  const gap = 3
  const barWidth = (width - gap * (bars.length - 1)) / Math.max(bars.length, 1)
  const max = Math.max(limit ?? 0, ...bars.map((bar) => Math.max(bar.value, bar.limit ?? 0)), 1)
  const y = (value: number) => height - (value / max) * (height - 2)

  // One horizontal step per day that has its own limit, joined to the next day's.
  let steps = ""
  bars.forEach((bar, index) => {
    if (typeof bar.limit !== "number") return
    const left = index === 0 ? 0 : index * (barWidth + gap) - gap / 2
    const right = index === bars.length - 1 ? width : index * (barWidth + gap) + barWidth + gap / 2
    const joined = index > 0 && typeof bars[index - 1].limit === "number"
    const level = y(Math.max(bar.limit, 0))
    steps += `${joined ? "L" : "M"}${left} ${level} L${right} ${level} `
  })

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className={cn("h-9 w-full overflow-visible", className)}
    >
      {bars.map((bar, index) => {
        const top = y(bar.value)
        return (
          <rect
            key={bar.key}
            x={index * (barWidth + gap)}
            y={Math.min(top, height - 1.5)}
            width={barWidth}
            height={Math.max(height - top, 1.5)}
            rx={1.5}
            className={index === bars.length - 1 ? activeClassName : barClassName}
          >
            <title>{bar.label}</title>
          </rect>
        )
      })}
      {steps ? (
        <path d={steps} fill="none" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" className={limitClassName} />
      ) : typeof limit === "number" && limit > 0 && (
        <line
          x1={0}
          x2={width}
          y1={y(limit)}
          y2={y(limit)}
          strokeDasharray="2 2"
          vectorEffect="non-scaling-stroke"
          className={limitClassName}
        />
      )}
    </svg>
  )
}
