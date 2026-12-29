import * as React from "react"

import { cn } from "@/lib/utils"

interface ListRowProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  leading?: React.ReactNode
  title: React.ReactNode
  meta?: React.ReactNode
  trailing?: React.ReactNode
  /** Renders the row as a button when set. */
  onSelect?: () => void
  /** A 3px state edge on the left (due soon, over budget). */
  edge?: "caution" | "negative" | "primary"
}

const edgeClass = {
  caution: "before:bg-caution",
  negative: "before:bg-negative",
  primary: "before:bg-primary",
}

/**
 * The one list row: leading visual, title with one meta line, trailing amount
 * or control. Rows sit edge to edge inside a List and are divided by rules.
 */
export const ListRow = React.forwardRef<HTMLElement, ListRowProps>(
  ({ leading, title, meta, trailing, onSelect, edge, className, role, ...props }, ref) => {
    const content = (
      <>
        {leading}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base text-foreground">{title}</span>
          {meta && <span className="mt-0.5 block truncate text-sm text-muted-foreground">{meta}</span>}
        </span>
        {trailing}
      </>
    )
    const classes = cn(
      "relative flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left",
      edge && "before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r-full before:content-['']",
      edge && edgeClass[edge],
      onSelect && "transition-colors hover:bg-surface-2/60 focus-visible:bg-surface-2 focus-visible:outline-none",
      className
    )

    if (onSelect) {
      const button = (
        <button
          ref={ref as React.Ref<HTMLButtonElement>}
          type="button"
          className={classes}
          onClick={onSelect}
          {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)}
        >
          {content}
        </button>
      )
      // role="listitem" goes on a wrapper so the row keeps its button role.
      return role === "listitem" ? <div role="listitem">{button}</div> : button
    }

    return (
      <div ref={ref as React.Ref<HTMLDivElement>} role={role} className={classes} {...props}>
        {content}
      </div>
    )
  }
)
ListRow.displayName = "ListRow"

/** A divided list on one surface. Pass `flush` to drop the card border. */
export const List: React.FC<React.HTMLAttributes<HTMLDivElement> & { flush?: boolean }> = ({
  className,
  flush = false,
  ...props
}) => (
  <div
    role="list"
    className={cn(
      "divide-y divide-border overflow-hidden",
      !flush && "rounded-lg border bg-surface",
      className
    )}
    {...props}
  />
)
