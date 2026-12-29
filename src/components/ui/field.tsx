import * as React from "react"

import { cn } from "@/lib/utils"
import { Label } from "./label"

/** Label above a control, with an optional hint or error line under it. */
export const Field: React.FC<{
  label: React.ReactNode
  htmlFor: string
  error?: string | null
  hint?: React.ReactNode
  className?: string
  children: React.ReactNode
}> = ({ label, htmlFor, error, hint, className, children }) => (
  <div className={cn("flex flex-col gap-1.5", className)}>
    <Label htmlFor={htmlFor}>{label}</Label>
    {children}
    {error ? (
      <p role="alert" className="text-sm text-negative">{error}</p>
    ) : hint ? (
      <p className="text-sm text-subtle">{hint}</p>
    ) : null}
  </div>
)
