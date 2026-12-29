import * as React from "react"

import { cn } from "@/lib/utils"
import { useT } from "@/lib/i18n"
import { CategoryIcon } from "@/lib/categories"

/**
 * A grid of large category targets, most-used first. Tapping one selects it;
 * the capture sheet saves on that tap when the other fields are ready.
 */
export const CategoryPicker: React.FC<{
  categories: string[]
  value?: string
  onSelect: (category: string) => void
  className?: string
}> = ({ categories, value, onSelect, className }) => {
  const t = useT()
  return (
    <div role="radiogroup" aria-label={t("Category")} className={cn("grid grid-cols-4 gap-2", className)}>
      {categories.map((category) => {
        const selected = value === category
        return (
          <button
            key={category}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onSelect(category)}
            className={cn(
              "flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-md border px-1 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "border-primary bg-primary-soft text-foreground"
                : "border-border bg-surface text-muted-foreground hover:text-foreground"
            )}
          >
            <CategoryIcon category={category} size="md" />
            <span className="line-clamp-2 text-center leading-tight">{t(category)}</span>
          </button>
        )
      })}
    </div>
  )
}
