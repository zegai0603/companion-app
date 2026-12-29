import * as React from "react"

import { cn } from "@/lib/utils"

/** A section title with an optional count and a trailing action. No kicker line. */
export const SectionHeader: React.FC<{
  title: React.ReactNode
  count?: number
  action?: React.ReactNode
  id?: string
  className?: string
}> = ({ title, count, action, id, className }) => (
  <div className={cn("flex min-h-11 items-center justify-between gap-3", className)}>
    <h2 id={id} className="flex items-baseline gap-2 text-lg font-semibold">
      {title}
      {typeof count === "number" && (
        <span className="num text-sm font-normal text-subtle">{count}</span>
      )}
    </h2>
    {action}
  </div>
)
