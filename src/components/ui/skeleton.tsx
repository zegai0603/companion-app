import * as React from "react"

import { cn } from "@/lib/utils"
import { useT } from "@/lib/i18n"

export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
  <span aria-hidden="true" className={cn("block animate-pulse rounded bg-surface-2", className)} />
)

/** Placeholder rows shaped like ListRow. */
export const ListSkeleton: React.FC<{ rows?: number; className?: string }> = ({
  rows = 3,
  className,
}) => {
  const t = useT()
  return (
    <div role="status" className={cn("divide-y divide-border rounded-lg border bg-surface", className)}>
      <span className="sr-only">{t("Loading")}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
          <Skeleton className="h-9 w-9 rounded-full" />
          <span className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </span>
          <Skeleton className="h-3.5 w-14" />
        </div>
      ))}
    </div>
  )
}
