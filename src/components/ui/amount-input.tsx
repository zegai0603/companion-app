import * as React from "react"

import { cn } from "@/lib/utils"

/** Keeps digits and one decimal point with at most two decimals. */
export const sanitizeAmount = (raw: string): string => {
  const cleaned = raw.replace(/[^\d.]/g, "")
  const [whole, ...rest] = cleaned.split(".")
  if (rest.length === 0) return whole.replace(/^0+(?=\d)/, "")
  return `${whole.replace(/^0+(?=\d)/, "") || "0"}.${rest.join("").slice(0, 2)}`
}

export const parseAmount = (value: string): number => {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

interface AmountInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "size"> {
  value: string
  onValueChange: (value: string) => void
  size?: "lg" | "md"
}

/**
 * A text field with the decimal keypad and a currency prefix. No browser
 * spinners; values stay as strings until saved.
 */
export const AmountInput = React.forwardRef<HTMLInputElement, AmountInputProps>(
  ({ value, onValueChange, size = "md", className, ...props }, ref) => (
    <div
      className={cn(
        "flex items-baseline gap-1 rounded-md border border-input bg-surface px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/25",
        size === "lg" ? "h-16" : "h-11",
        className
      )}
    >
      <span aria-hidden="true" className={cn("text-subtle", size === "lg" ? "text-xl" : "text-base")}>
        $
      </span>
      <input
        ref={ref}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        value={value}
        onChange={(event) => onValueChange(sanitizeAmount(event.target.value))}
        className={cn(
          "num h-full min-w-0 flex-1 bg-transparent font-semibold text-foreground placeholder:text-subtle/70 focus:outline-none",
          size === "lg" ? "text-display" : "text-base"
        )}
        {...props}
      />
    </div>
  )
)
AmountInput.displayName = "AmountInput"
