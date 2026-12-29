import React, { FormEvent, useEffect, useState } from "react";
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
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { List, ListRow } from "@/components/ui/list-row";
import { useT } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
import { BudgetEntry, BudgetTemplate } from "../../types/types";

const templateTotal = (template: BudgetTemplate) =>
  template.templateEntries.reduce((sum, entry) => sum + entry.amount, 0);

export type BudgetSheetTarget = { kind: "edit"; budget: BudgetEntry } | { kind: "add"; categories: string[] };

/** Edit one category's amount, or add a budget for a category that has none. */
export const BudgetAmountSheet: React.FC<{
  target: BudgetSheetTarget | null;
  onClose: () => void;
  onSave: (category: string, amount: number) => Promise<void>;
  onRemove: (budget: BudgetEntry) => void;
}> = ({ target, onClose, onSave, onRemove }) => {
  const t = useT();
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const editing = target?.kind === "edit" ? target.budget : null;

  useEffect(() => {
    if (!target) return;
    setError(null);
    setAmount(target.kind === "edit" ? String(target.budget.amount) : "");
    setCategory(target.kind === "edit" ? target.budget.category : target.categories[0]);
  }, [target]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const value = Math.round(parseAmount(amount) * 100) / 100;
    if (!category) {
      setError(t("Pick a category."));
      return;
    }
    if (value <= 0) {
      setError(t("Enter an amount."));
      return;
    }
    setIsSaving(true);
    try {
      await onSave(category, value);
      onClose();
    } catch (saveError) {
      console.error("Could not save budget:", saveError);
      setError(t("Could not save. Check your connection and try again."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="flex flex-col">
          <DialogHeader>
            <DialogTitle>
              {editing ? t("{category} budget", { category: t(editing.category) }) : t("Add category budget")}
            </DialogTitle>
            <DialogDescription className="sr-only">{t("Set how much this category can use this month.")}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {target?.kind === "add" && (
              <CategoryPicker
                categories={target.categories}
                value={category}
                onSelect={(next) => {
                  setCategory(next);
                  setError(null);
                }}
              />
            )}
            <Field label={t("Monthly amount")} htmlFor="budget-amount" error={error}>
              <AmountInput
                id="budget-amount"
                size="lg"
                autoFocus
                value={amount}
                onValueChange={(value) => {
                  setAmount(value);
                  setError(null);
                }}
                aria-invalid={Boolean(error)}
                enterKeyHint="done"
              />
            </Field>
          </DialogBody>
          <DialogFooter>
            {editing && (
              <Button
                variant="ghost"
                className="text-negative hover:text-negative"
                onClick={() => {
                  onClose();
                  onRemove(editing);
                }}
              >
                <Trash2 />
                {t("Remove budget")}
              </Button>
            )}
            <Button type="submit" disabled={isSaving} className="w-full sm:w-auto">
              {t("Save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export type TemplateSheet = "apply" | "save" | "delete" | null;

/** Apply, save or delete budget templates. */
export const TemplateSheets: React.FC<{
  sheet: TemplateSheet;
  onClose: () => void;
  templates: BudgetTemplate[];
  currentTotal: number;
  currentCount: number;
  onApply: (template: BudgetTemplate) => Promise<void>;
  onSave: (name: string) => Promise<void>;
  onDelete: (template: BudgetTemplate) => void;
}> = ({ sheet, onClose, templates, currentTotal, currentCount, onApply, onSave, onDelete }) => {
  const t = useT();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!sheet) return;
    setName("");
    setError(null);
    setIsSaving(false);
  }, [sheet]);

  const run = async (action: () => Promise<void>) => {
    setIsSaving(true);
    try {
      await action();
      onClose();
    } catch (saveError) {
      console.error("Could not update templates:", saveError);
      setError(t("Could not save. Check your connection and try again."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("Name the template."));
      return;
    }
    void run(() => onSave(name.trim()));
  };

  const templateList = (onPick: (template: BudgetTemplate) => void, destructive: boolean) =>
    templates.length === 0 ? (
      <EmptyState title={t("No templates yet")} description={t("Save this month’s budget as a template to reuse it.")} />
    ) : (
      <List>
        {templates.map((template) => (
          <ListRow
            key={template.id}
            role="listitem"
            onSelect={isSaving ? undefined : () => onPick(template)}
            title={template.name}
            meta={t("{count} categories · {amount}", {
              count: template.templateEntries.length,
              amount: formatMoney(templateTotal(template), { cents: false }),
            })}
            trailing={
              destructive ? (
                <span className="flex shrink-0 items-center text-negative">
                  <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
                  <span className="sr-only">{t("Delete")}</span>
                </span>
              ) : (
                <span className="shrink-0 text-sm font-medium text-primary">{t("Apply")}</span>
              )
            }
          />
        ))}
      </List>
    );

  return (
    <Dialog open={sheet !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {sheet === "save" ? (
          <form onSubmit={handleSave} noValidate className="flex flex-col">
            <DialogHeader>
              <DialogTitle>{t("Save as template")}</DialogTitle>
              <DialogDescription>
                {t("{count} categories · {amount}", { count: currentCount, amount: formatMoney(currentTotal, { cents: false }) })}
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <Field label={t("Template name")} htmlFor="template-name" error={error}>
                <Input
                  id="template-name"
                  autoFocus
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError(null);
                  }}
                  placeholder={t("e.g. Normal month")}
                  aria-invalid={Boolean(error)}
                  autoComplete="off"
                />
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button type="submit" disabled={isSaving} className="w-full sm:w-auto">
                {t("Save template")}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{sheet === "delete" ? t("Delete a template") : t("Apply a template")}</DialogTitle>
              <DialogDescription>
                {sheet === "delete"
                  ? t("Deleting a template does not change any month’s budget.")
                  : t("Replaces this month’s budget with a copy. Later edits do not change the template.")}
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="pb-4 sm:pb-5">
              {templateList((template) => {
                if (sheet === "delete") {
                  onClose();
                  onDelete(template);
                } else {
                  void run(() => onApply(template));
                }
              }, sheet === "delete")}
              {error && (
                <p role="alert" className="text-sm text-negative">
                  {error}
                </p>
              )}
            </DialogBody>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
