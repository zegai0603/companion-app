import React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { TaskGroupColorToken } from "@/types/types";
import { getGroupColor, GROUP_COLORS } from "./taskUi";

/** The fixed-size swatch used wherever a group appears. */
export const GroupDot: React.FC<{ color: TaskGroupColorToken | null | undefined; className?: string }> = ({
  color,
  className,
}) => (
  <span
    aria-hidden="true"
    className={cn("inline-block h-2 w-2 shrink-0 rounded-full", getGroupColor(color).dot, className)}
  />
);

/** Ten colour targets in two rows of five; each maps a stored colour to a token. */
export const ColorSwatches: React.FC<{
  value: TaskGroupColorToken;
  onChange: (value: TaskGroupColorToken) => void;
  label: string;
}> = ({ value, onChange, label }) => {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-2">
      {GROUP_COLORS.map((color) => {
        const selected = color.value === value;
        return (
          <button
            key={color.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={t(color.label)}
            title={t(color.label)}
            onClick={() => onChange(color.value)}
            className={cn(
              "flex h-11 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected ? "border-foreground/60 bg-surface-2" : "border-border bg-surface hover:bg-surface-2"
            )}
          >
            <span className={cn("flex h-5 w-5 items-center justify-center rounded-full", color.dot)}>
              {selected && <Check className="h-3 w-3 text-surface" strokeWidth={3} aria-hidden="true" />}
            </span>
          </button>
        );
      })}
    </div>
  );
};
