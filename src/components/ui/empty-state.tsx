import * as React from "react"

import { cn } from "@/lib/utils"

/** One line of what is empty, one of what to do, and an optional action. */
export const EmptyState: React.FC<{
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}> = ({ title, description, action, className }) => (
  <div className={cn("flex flex-col items-center gap-1 px-4 py-8 text-center", className)}>
    <p className="text-base font-medium text-foreground">{title}</p>
    {description && <p className="max-w-xs text-sm text-muted-foreground">{description}</p>}
    {action && <div className="mt-3">{action}</div>}
  </div>
)
