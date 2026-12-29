import React, { FormEvent, useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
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
import { AmountInput, parseAmount } from "@/components/ui/amount-input";
import { CategoryPicker } from "@/components/ui/category-picker";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DayOfMonthPicker } from "@/components/ui/date-picker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useT } from "@/lib/i18n";
import { CATEGORIES } from "@/lib/categories";
import { parseDateKey } from "@/lib/tasks";
import { RecurringTransaction, Transaction } from "../../types/types";
import { MONTHS, WEEKDAYS, WEEKDAY_SHORT } from "./recurringSchedule";

type Mode = "Expense" | "Income" | "Saving";
type SavingType = "Savings" | "Investment";
type Frequency = RecurringTransaction["frequency"];

/** The fields a rule stores, without its id and `lastAdded`. */
export type RecurringRuleData = Omit<RecurringTransaction, "id" | "lastAdded">;


const RecurringSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The rule being edited, or null to add one. */
  rule: RecurringTransaction | null;
  todayDateKey: string;
  onSave: (data: RecurringRuleData) => Promise<void>;
  onDelete: (rule: RecurringTransaction) => void;
}> = ({ open, onOpenChange, rule, todayDateKey, onSave, onDelete }) => {
  const t = useT();
  const [mode, setMode] = useState<Mode>("Expense");
  const [savingType, setSavingType] = useState<SavingType>("Savings");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string | undefined>();
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [dayOfWeek, setDayOfWeek] = useState("1");
  const [dayOfMonth, setDayOfMonth] = useState("1");
  const [monthOfYear, setMonthOfYear] = useState("1");
  const [errors, setErrors] = useState<{ amount?: string; description?: string; category?: string; form?: string }>({});
  const [isSaving, setIsSaving] = useState(false);
  const descriptionRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const today = parseDateKey(todayDateKey);
    setErrors({});
    setIsSaving(false);
    setMode(rule ? (rule.type === "Savings" || rule.type === "Investment" ? "Saving" : rule.type) : "Expense");
    setSavingType(rule?.type === "Investment" ? "Investment" : "Savings");
    setAmount(rule ? String(rule.amount) : "");
    setDescription(rule?.description ?? "");
    setCategory(rule?.category);
    setFrequency(rule?.frequency ?? "monthly");
    setDayOfWeek(String(rule?.dayOfWeek ?? today.getDay()));
    setDayOfMonth(String(rule?.dayOfMonth ?? today.getDate()));
    setMonthOfYear(String(rule?.monthOfYear ?? today.getMonth() + 1));
  }, [open, rule, todayDateKey]);

  const type: Transaction["type"] = mode === "Saving" ? savingType : mode;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = Math.round(parseAmount(amount) * 100) / 100;
    const nextErrors = {
      amount: parsed > 0 ? undefined : t("Enter an amount."),
      description: description.trim() ? undefined : t("Add a description."),
      category: category && CATEGORIES[type].includes(category) ? undefined : t("Pick a category."),
    };
    setErrors(nextErrors);
    if (nextErrors.amount || nextErrors.description || nextErrors.category) {
      if (nextErrors.description && !nextErrors.amount) descriptionRef.current?.focus();
      return;
    }

    const data: RecurringRuleData = {
      description: description.trim(),
      amount: parsed,
      type,
      category: category!,
      frequency,
    };
    if (frequency === "weekly") data.dayOfWeek = Number(dayOfWeek);
    if (frequency === "monthly" || frequency === "yearly") data.dayOfMonth = Number(dayOfMonth);
    if (frequency === "yearly") data.monthOfYear = Number(monthOfYear);

    setIsSaving(true);
    try {
      await onSave(data);
      onOpenChange(false);
    } catch (error) {
      console.error("Could not save recurring rule:", error);
      setErrors({ form: t("Could not save. Check your connection and try again.") });
    } finally {
      setIsSaving(false);
    }
  };

  const dayOfMonthSelect = (
    <Field
      label={t("Day of month")}
      htmlFor="recurring-day"
      hint={Number(dayOfMonth) > 28 ? t("Months without this day are skipped.") : undefined}
    >
      <DayOfMonthPicker id="recurring-day" value={dayOfMonth} onChange={setDayOfMonth} />
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="flex flex-col">
          <DialogHeader>
            <DialogTitle>{rule ? t("Edit rule") : t("New recurring rule")}</DialogTitle>
            <DialogDescription className="sr-only">{t("Repeats an entry on a schedule.")}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <ToggleGroup
              type="single"
              value={mode}
              onValueChange={(value) => {
                if (!value) return;
                setMode(value as Mode);
                setCategory(undefined);
              }}
              aria-label={t("Entry type")}
            >
              <ToggleGroupItem value="Expense">{t("Expense")}</ToggleGroupItem>
              <ToggleGroupItem value="Income">{t("Income")}</ToggleGroupItem>
              <ToggleGroupItem value="Saving">{t("Saving")}</ToggleGroupItem>
            </ToggleGroup>

            <Field label={t("Amount")} htmlFor="recurring-amount" error={errors.amount}>
              <AmountInput
                id="recurring-amount"
                size="lg"
                autoFocus={!rule}
                value={amount}
                onValueChange={setAmount}
                aria-invalid={Boolean(errors.amount)}
                enterKeyHint="next"
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    descriptionRef.current?.focus();
                  }
                }}
              />
            </Field>

            <Field label={t("Description")} htmlFor="recurring-description" error={errors.description}>
              <Input
                ref={descriptionRef}
                id="recurring-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={t("e.g. Rent, Netflix, Salary")}
                aria-invalid={Boolean(errors.description)}
                autoComplete="off"
              />
            </Field>

            {mode === "Saving" && (
              <ToggleGroup
                type="single"
                value={savingType}
                onValueChange={(value) => {
                  if (!value) return;
                  setSavingType(value as SavingType);
                  setCategory(undefined);
                }}
                aria-label={t("Saving type")}
              >
                <ToggleGroupItem value="Savings">{t("Savings")}</ToggleGroupItem>
                <ToggleGroupItem value="Investment">{t("Investment")}</ToggleGroupItem>
              </ToggleGroup>
            )}

            <div className="flex flex-col gap-1.5">
              <CategoryPicker categories={CATEGORIES[type]} value={category} onSelect={setCategory} />
              {errors.category && (
                <p role="alert" className="text-sm text-negative">
                  {errors.category}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-muted-foreground">{t("Repeats")}</span>
              <ToggleGroup
                type="single"
                value={frequency}
                onValueChange={(value) => value && setFrequency(value as Frequency)}
                aria-label={t("Repeats")}
              >
                <ToggleGroupItem value="daily">{t("Daily")}</ToggleGroupItem>
                <ToggleGroupItem value="weekly">{t("Weekly")}</ToggleGroupItem>
                <ToggleGroupItem value="monthly">{t("Monthly")}</ToggleGroupItem>
                <ToggleGroupItem value="yearly">{t("Yearly")}</ToggleGroupItem>
              </ToggleGroup>
            </div>

            {frequency === "weekly" && (
              <Field label={t("Day of week")} htmlFor="recurring-weekday">
                <ToggleGroup
                  id="recurring-weekday"
                  type="single"
                  value={dayOfWeek}
                  onValueChange={(value) => value && setDayOfWeek(value)}
                  aria-label={t("Day of week")}
                >
                  {WEEKDAYS.map((day, index) => (
                    <ToggleGroupItem key={day} value={String(index)} aria-label={t(day)} className="px-0">
                      {t(WEEKDAY_SHORT[index])}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>
            )}
            {frequency === "monthly" && dayOfMonthSelect}
            {frequency === "yearly" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Month")} htmlFor="recurring-month">
                  <Select value={monthOfYear} onValueChange={setMonthOfYear}>
                    <SelectTrigger id="recurring-month">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {MONTHS.map((month, index) => (
                        <SelectItem key={month} value={String(index + 1)}>
                          {t(month)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                {dayOfMonthSelect}
              </div>
            )}

            {errors.form && (
              <p role="alert" className="text-sm text-negative">
                {errors.form}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            {rule && (
              <Button
                variant="ghost"
                className="text-negative hover:text-negative"
                onClick={() => {
                  onOpenChange(false);
                  onDelete(rule);
                }}
              >
                <Trash2 />
                {t("Delete")}
              </Button>
            )}
            <Button type="submit" disabled={isSaving} className="w-full sm:w-auto">
              {rule ? t("Save changes") : t("Add rule")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default RecurringSheet;
