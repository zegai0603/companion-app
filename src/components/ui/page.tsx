import * as React from "react"

import { cn } from "@/lib/utils"

/** Vertical rhythm for every destination: 16px between regions, 24px from 600px. */
export const PageStack: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn("flex flex-col gap-4 sm:gap-6", className)} {...props} />
)

/** A titled region of a page. */
export const PageSection: React.FC<React.HTMLAttributes<HTMLElement>> = ({ className, ...props }) => (
  <section className={cn("flex flex-col gap-2", className)} {...props} />
)
