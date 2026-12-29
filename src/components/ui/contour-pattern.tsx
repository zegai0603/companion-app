import * as React from "react"

import { cn } from "@/lib/utils"

const WIDTH = 600
const HEIGHT = 300

/** One closed, gently irregular ring, like a line on a topographic map. */
const ringPath = (cx: number, cy: number, radius: number, seed: number): string => {
  const steps = 96
  const points = Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * Math.PI * 2
    const wobble =
      1 +
      0.07 * Math.sin(3 * angle + seed) +
      0.045 * Math.sin(5 * angle + seed * 1.7) +
      0.025 * Math.sin(8 * angle - seed * 0.6)
    const r = radius * wobble
    return `${(cx + Math.cos(angle) * r * 1.35).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`
  })
  return `M${points.join("L")}Z`
}

/** Two peaks: a large one off the top-right corner and a small one at the bottom-left. */
const RINGS: { d: string; opacity: number }[] = [
  ...Array.from({ length: 11 }, (_, index) => ({
    d: ringPath(560, -10, 26 + index * 24, 0.9 + index * 0.35),
    opacity: 1 - index * 0.06,
  })),
  ...Array.from({ length: 5 }, (_, index) => ({
    d: ringPath(30, 330, 34 + index * 26, 2.4 + index * 0.4),
    opacity: 0.7 - index * 0.08,
  })),
]

/**
 * Fine contour lines drawn over the hero surface. Decorative only: it sits
 * behind the content, ignores the pointer and is hidden from assistive tech.
 */
export const ContourPattern: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    aria-hidden="true"
    focusable="false"
    viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    preserveAspectRatio="xMaxYMid slice"
    className={cn("pointer-events-none absolute inset-0 -z-10 h-full w-full text-hero-line", className)}
  >
    {RINGS.map((ring, index) => (
      <path
        key={index}
        d={ring.d}
        fill="none"
        stroke="currentColor"
        strokeWidth={1}
        strokeOpacity={0.22 * ring.opacity}
        vectorEffect="non-scaling-stroke"
      />
    ))}
  </svg>
)
