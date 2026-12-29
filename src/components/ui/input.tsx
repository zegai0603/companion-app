import * as React from "react"

import { cn } from "@/lib/utils"

export const fieldClassName =
  "flex h-11 w-full rounded-md border border-input bg-surface px-3 text-base text-foreground transition-colors placeholder:text-subtle focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-negative"

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => (
    <input type={type} className={cn(fieldClassName, className)} ref={ref} {...props} />
  )
)
Input.displayName = "Input"

export { Input }
