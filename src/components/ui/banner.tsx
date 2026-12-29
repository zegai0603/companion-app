import * as React from "react"
import { AlertTriangle, CircleAlert, Info } from "lucide-react"

import { cn } from "@/lib/utils"

const tones = {
  info: { className: "bg-primary-soft text-foreground [&_svg]:text-primary", icon: Info },
  caution: { className: "bg-caution-soft text-foreground [&_svg]:text-caution", icon: AlertTriangle },
  negative: { className: "bg-negative-soft text-foreground [&_svg]:text-negative", icon: CircleAlert },
}

/** An inline message for errors and states that need attention. */
export const Banner: React.FC<{
  tone?: keyof typeof tones
  title?: React.ReactNode
  children?: React.ReactNode
  action?: React.ReactNode
  className?: string
}> = ({ tone = "info", title, children, action, className }) => {
  const Icon = tones[tone].icon
  return (
    <div
      role={tone === "negative" ? "alert" : "status"}
      className={cn("flex items-start gap-3 rounded-lg px-4 py-3", tones[tone].className, className)}
    >
      <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        {title && <p className="text-base font-medium">{title}</p>}
        {children && <div className="text-muted-foreground">{children}</div>}
      </div>
      {action}
    </div>
  )
}
