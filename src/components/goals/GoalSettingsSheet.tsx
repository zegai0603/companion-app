import React, { FormEvent, useEffect, useState } from "react";
import { Timestamp } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/date-picker";
import { AmountInput, parseAmount, sanitizeAmount } from "@/components/ui/amount-input";
import { useToast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { getDefaultTargetDate } from "@/lib/goalPlanning";
import { Goal } from "../../types/types";
import { GoalPatch } from "./goalData";
import { DEFAULT_EXPECTED_RETURN, DEFAULT_STOCK_SHARE } from "./goalMath";

interface Draft {
  name: string;
  target: string;
  current: string;
  targetDate: string;
  expectedReturn: string;
  stockShare: string;
}

const draftFrom = (goal: Goal | null): Draft => ({
  name: goal?.name ?? "",
  target: goal && goal.targetAmount > 0 ? String(goal.targetAmount) : "",
  current: goal && goal.currentAmount > 0 ? String(goal.currentAmount) : "",
  targetDate: goal?.targetDate ?? getDefaultTargetDate(),
  expectedReturn: String(goal?.expectedAnnualReturn ?? DEFAULT_EXPECTED_RETURN),
  stockShare: String(goal?.investmentAllocationPercent ?? DEFAULT_STOCK_SHARE),
});

/** Name, target, balance, deadline and the return assumptions behind the plan. */
const GoalSettingsSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal: Goal | null;
  onSave: (patch: GoalPatch) => Promise<void>;
}> = ({ open, onOpenChange, goal, onSave }) => {
  const t = useT();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(goal));
  const [errors, setErrors] = useState<{ name?: string; target?: string }>({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(draftFrom(goal));
    setErrors({});
    // Reset only when the sheet opens so live updates never overwrite typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const update = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = {
      name: draft.name.trim() ? undefined : t("Give the goal a name."),
      target: parseAmount(draft.target) > 0 ? undefined : t("Enter a target amount."),
    };
    setErrors(nextErrors);
    if (nextErrors.name || nextErrors.target) return;

    setIsSaving(true);
    try {
      await onSave({
        name: draft.name.trim(),
        targetAmount: parseAmount(draft.target),
        currentAmount: parseAmount(draft.current),
        targetDate: draft.targetDate || getDefaultTargetDate(),
        expectedAnnualReturn: parseAmount(draft.expectedReturn),
        investmentAllocationPercent: Math.min(Math.max(parseAmount(draft.stockShare), 0), 100),
        isManuallySet: true,
        createdAt: goal?.createdAt ?? Timestamp.now(),
      });
      onOpenChange(false);
      toast({ message: t("Goal saved") });
    } catch (error) {
      console.error("Could not save goal:", error);
      toast({ message: t("Could not save. Check your connection and try again."), tone: "negative" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="flex flex-col">
          <DialogHeader>
            <DialogTitle>{goal ? t("Goal settings") : t("Set a goal")}</DialogTitle>
            <DialogDescription>{t("One long-term target. The plan works out what to save each month.")}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field label={t("Goal name")} htmlFor="goal-name" error={errors.name}>
              <Input
                id="goal-name"
                autoFocus
                value={draft.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder={t("e.g. House deposit")}
                aria-invalid={Boolean(errors.name)}
                autoComplete="off"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("Target")} htmlFor="goal-target" error={errors.target}>
                <AmountInput
                  id="goal-target"
                  value={draft.target}
                  onValueChange={(value) => update({ target: value })}
                  aria-invalid={Boolean(errors.target)}
                />
              </Field>
              <Field label={t("Saved so far")} htmlFor="goal-current">
                <AmountInput id="goal-current" value={draft.current} onValueChange={(value) => update({ current: value })} />
              </Field>
            </div>
            <Field label={t("Deadline month")} htmlFor="goal-deadline">
              <MonthPicker
                id="goal-deadline"
                clearable
                value={draft.targetDate}
                onChange={(targetDate) => update({ targetDate })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("Yearly return (%)")} htmlFor="goal-return" hint={t("On the stock share")}>
                <Input
                  id="goal-return"
                  inputMode="decimal"
                  autoComplete="off"
                  className="num"
                  value={draft.expectedReturn}
                  onChange={(event) => update({ expectedReturn: sanitizeAmount(event.target.value) })}
                />
              </Field>
              <Field label={t("Share in stocks (%)")} htmlFor="goal-stocks" hint={t("The rest stays in cash")}>
                <Input
                  id="goal-stocks"
                  inputMode="numeric"
                  autoComplete="off"
                  className="num"
                  value={draft.stockShare}
                  onChange={(event) => update({ stockShare: sanitizeAmount(event.target.value).split(".")[0] })}
                />
              </Field>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="submit" disabled={isSaving} className="w-full sm:w-auto">
              {t("Save goal")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default GoalSettingsSheet;
