import * as React from "react"
import { X } from "lucide-react"

import { cn } from "@/lib/utils"
import { useT } from "@/lib/i18n"

interface ToastOptions {
  message: string
  tone?: "default" | "negative"
  /** e.g. Undo. Runs once and closes the toast. */
  action?: { label: string; onAction: () => void }
  duration?: number
}

interface ToastItem extends ToastOptions {
  id: number
}

const ToastContext = React.createContext<((options: ToastOptions) => void) | null>(null)

/** Feedback for saves, deletes (with Undo) and failures. One toast at a time. */
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const t = useT()
  const [toast, setToast] = React.useState<ToastItem | null>(null)
  const timer = React.useRef<number | undefined>(undefined)

  const dismiss = React.useCallback(() => {
    window.clearTimeout(timer.current)
    setToast(null)
  }, [])

  const show = React.useCallback((options: ToastOptions) => {
    window.clearTimeout(timer.current)
    const item = { ...options, id: Date.now() }
    setToast(item)
    timer.current = window.setTimeout(
      () => setToast((current) => (current?.id === item.id ? null : current)),
      options.duration ?? (options.action ? 6000 : 3500)
    )
  }, [])

  React.useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--dock-height)+env(safe-area-inset-bottom)+0.75rem)] z-[60] flex justify-center px-4 lg:bottom-6"
      >
        {toast && (
          <div
            key={toast.id}
            role={toast.tone === "negative" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex w-full max-w-sm items-center gap-2 rounded-lg py-1.5 pl-4 pr-1.5 shadow-elevated animate-in fade-in-0 slide-in-from-bottom-2",
              toast.tone === "negative" ? "bg-negative text-primary-foreground" : "bg-foreground text-background"
            )}
          >
            <p className="min-w-0 flex-1 py-1.5 text-base">{toast.message}</p>
            {toast.action && (
              <button
                type="button"
                className="h-9 shrink-0 rounded px-3 text-base font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background"
                onClick={() => {
                  toast.action?.onAction()
                  dismiss()
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label={t("Dismiss")}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded opacity-70 hover:opacity-100"
              onClick={dismiss}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = (): ((options: ToastOptions) => void) => {
  const context = React.useContext(ToastContext)
  if (!context) throw new Error("useToast must be used within a ToastProvider")
  return context
}
