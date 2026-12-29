import React, { useMemo, useRef, useState } from "react";
import { BookCopy, MoreHorizontal, Plus, Save, Trash2 } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { List, ListRow } from "@/components/ui/list-row";
import { MetricStrip } from "@/components/ui/metric-strip";
import { PageSection, PageStack } from "@/components/ui/page";
import { budgetTone, ProgressBar } from "@/components/ui/progress-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { useToast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { CategoryIcon, EXPENSE_CATEGORIES, isSpendingBudget } from "@/lib/categories";
import { formatMoney, getMonthId } from "@/lib/format";
import {
  calculateRequiredMonthlyContribution,
  getDefaultTargetDate,
  getMonthsRemaining,
} from "@/lib/goalPlanning";
import { cn } from "@/lib/utils";
import { BudgetAmountSheet, BudgetSheetTarget, TemplateSheet, TemplateSheets } from "./money/BudgetSheets";
import { getCategoryKey, useBudgetStore, useDuplicateBudgetRepair, useTemplateStore } from "./money/budgetData";
import { usePrimaryGoal } from "./goals/goalData";
import { BudgetEntry, BudgetTemplate, Goal, Transaction } from "../types/types";

interface BudgetProps {
  monthlyTransactions: Transaction[];
  /** The viewed month's budgets, or last month's when this month has none yet. */
  monthlyBudgets: BudgetEntry[];
  viewedDate: Date;
  previewGoals?: Goal[];
  isPreview: boolean;
}

const sumBy = (transactions: Transaction[], category: string, types: Transaction["type"][]) =>
  transactions
    .filter((entry) => entry.category === category && types.includes(entry.type))
    .reduce((sum, entry) => sum + entry.amount, 0);

/** The month's category budgets: what is planned, spent and left, plus templates. */
const Budget: React.FC<BudgetProps> = ({ monthlyTransactions, monthlyBudgets, viewedDate, previewGoals, isPreview }) => {
  const t = useT();
  const toast = useToast();
  const month = getMonthId(viewedDate);
  const store = useBudgetStore(monthlyBudgets, month, isPreview);
  const templateStore = useTemplateStore(isPreview);
  const { goal } = usePrimaryGoal(previewGoals, isPreview);
  useDuplicateBudgetRepair(monthlyBudgets, month, isPreview);

  const [sheetTarget, setSheetTarget] = useState<BudgetSheetTarget | null>(null);
  const [templateSheet, setTemplateSheet] = useState<TemplateSheet>(null);
  // Which template this month's budget was copied from, for this session.
  const [applied, setApplied] = useState<{ month: string; name: string; edited: boolean } | null>(null);
  const appliedHere = applied?.month === month ? applied : null;

  const { budgets, isCarriedOver } = store;
  const spendingBudgets = useMemo(() => budgets.filter(isSpendingBudget), [budgets]);
  const setAsideBudgets = budgets.filter((budget) => !isSpendingBudget(budget));

  const totalBudget = spendingBudgets.reduce((sum, budget) => sum + budget.amount, 0);
  const totalSpent = monthlyTransactions
    .filter((entry) => entry.type === "Expense")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const left = totalBudget - totalSpent;
  const income = monthlyTransactions.filter((entry) => entry.type === "Income").reduce((sum, entry) => sum + entry.amount, 0);

  // Income minus the goal's required monthly contribution, floored at zero.
  const goalPlanBudget = useMemo(() => {
    if (!goal || income <= 0) return null;
    const required = calculateRequiredMonthlyContribution({
      targetAmount: goal.targetAmount,
      currentAmount: goal.currentAmount,
      monthsRemaining: getMonthsRemaining(viewedDate, goal.targetDate ?? getDefaultTargetDate(viewedDate)),
      expectedAnnualReturn: goal.expectedAnnualReturn ?? 5,
      investmentAllocationPercent: goal.investmentAllocationPercent ?? 40,
    });
    return Math.max(income - required, 0);
  }, [goal, income, viewedDate]);

  const rows = useMemo(
    () =>
      spendingBudgets
        .map((budget) => {
          const spent = sumBy(monthlyTransactions, budget.category, ["Expense"]);
          return { budget, spent, share: budget.amount > 0 ? spent / budget.amount : spent > 0 ? Infinity : 0 };
        })
        .sort((first, second) => {
          const firstOver = first.spent > first.budget.amount ? 1 : 0;
          const secondOver = second.spent > second.budget.amount ? 1 : 0;
          return secondOver - firstOver || second.share - first.share;
        }),
    [monthlyTransactions, spendingBudgets]
  );

  const usedKeys = new Set(budgets.map((budget) => getCategoryKey(budget.category)));
  const availableCategories = EXPENSE_CATEGORIES.filter((category) => !usedKeys.has(getCategoryKey(category)));

  const failed = (error: unknown) => {
    console.error("Could not save budget:", error);
    toast({ message: t("Could not save. Check your connection and try again."), tone: "negative" });
  };

  const markEdited = () => setApplied((current) => (current && current.month === month ? { ...current, edited: true } : current));

  const saveAmount = async (category: string, amount: number) => {
    store.setAmount(category, amount);
    markEdited();
    toast({ message: t("Budget saved") });
  };

  const removeBudget = (budget: BudgetEntry) => {
    try {
      const undo = store.remove(budget);
      markEdited();
      toast({
        message: t("Removed {category} budget", { category: t(budget.category) }),
        action: { label: t("Undo"), onAction: undo },
      });
    } catch (error) {
      failed(error);
    }
  };

  const applyTemplate = async (template: BudgetTemplate) => {
    const undo = store.apply(template.templateEntries);
    const previous = appliedHere;
    setApplied({ month, name: template.name, edited: false });
    toast({
      message: t("Applied {name}", { name: template.name }),
      action: {
        label: t("Undo"),
        onAction: () => {
          setApplied(previous);
          undo();
        },
      },
    });
  };

  const saveTemplate = async (name: string) => {
    templateStore.save(
      name,
      budgets.map(({ category, amount }) => ({ category, amount }))
    );
    toast({ message: t("Template saved") });
  };

  const deleteTemplate = (template: BudgetTemplate) => {
    try {
      const undo = templateStore.remove(template);
      toast({
        message: t("Deleted {name}", { name: template.name }),
        action: { label: t("Undo"), onAction: undo },
      });
    } catch (error) {
      console.error("Could not delete template:", error);
      toast({ message: t("Could not delete. Check your connection and try again."), tone: "negative" });
    }
  };

  const hasTemplates = templateStore.templates.length > 0;
  // The sheet opens once the menu has fully closed, so focus lands in the sheet.
  const pendingSheet = useRef<TemplateSheet>(null);
  const openAfterMenu = (sheet: TemplateSheet) => {
    pendingSheet.current = sheet;
  };
  const templateMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={t("Budget templates")}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (!pendingSheet.current) return;
          event.preventDefault();
          setTemplateSheet(pendingSheet.current);
          pendingSheet.current = null;
        }}
      >
        <DropdownMenuItem disabled={!hasTemplates} onSelect={() => openAfterMenu("apply")}>
          <BookCopy />
          {t("Apply a template")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={budgets.length === 0} onSelect={() => openAfterMenu("save")}>
          <Save />
          {t("Save as template")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!hasTemplates} onSelect={() => openAfterMenu("delete")}>
          <Trash2 />
          {t("Delete a template")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const addRow = availableCategories.length > 0 && (
    <ListRow
      role="listitem"
      onSelect={() => setSheetTarget({ kind: "add", categories: availableCategories })}
      leading={
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center text-primary">
          <Plus className="h-5 w-5" />
        </span>
      }
      title={<span className="font-medium text-primary">{t("Add category budget")}</span>}
    />
  );

  return (
    <PageStack>
      <MetricStrip
        metrics={[
          {
            label: t("Budgeted"),
            value: formatMoney(totalBudget, { cents: false }),
            hint: goalPlanBudget !== null && goalPlanBudget > 0 ? t("Goal plan {amount}", { amount: formatMoney(goalPlanBudget, { cents: false }) }) : undefined,
          },
          { label: t("Spent"), value: formatMoney(totalSpent, { cents: false }) },
          {
            label: t("Left"),
            value: totalBudget > 0 ? formatMoney(left, { cents: false }) : "–",
            tone: totalBudget > 0 && left < 0 ? "negative" : "default",
          },
        ]}
      />

      {isCarriedOver && <Banner tone="info">{t("Using last month’s budget. Change any amount to set this month’s.")}</Banner>}

      <PageSection aria-labelledby="budget-categories">
        <SectionHeader id="budget-categories" title={t("Categories")} count={spendingBudgets.length} action={templateMenu} />
        {appliedHere && (
          <p className="-mt-1 text-sm text-subtle">
            {appliedHere.edited
              ? t("Copied from {name}, then edited", { name: appliedHere.name })
              : t("Copied from {name}", { name: appliedHere.name })}
          </p>
        )}
        {rows.length === 0 ? (
          <div className="rounded-lg border bg-surface">
            <EmptyState
              title={t("No budget for this month")}
              description={t("Give a category a monthly amount to see what is left as you spend.")}
              action={
                availableCategories.length > 0 && (
                  <Button onClick={() => setSheetTarget({ kind: "add", categories: availableCategories })}>
                    <Plus />
                    {t("Add category budget")}
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <List>
            {rows.map(({ budget, spent }) => {
              const over = spent > budget.amount;
              const tone = budgetTone(spent, budget.amount);
              return (
                <ListRow
                  key={budget.id ?? budget.category}
                  role="listitem"
                  onSelect={() => setSheetTarget({ kind: "edit", budget })}
                  leading={<CategoryIcon category={budget.category} />}
                  title={t(budget.category)}
                  meta={
                    <>
                      <span className="num">
                        {t("{spent} of {budget}", {
                          spent: formatMoney(spent, { cents: false }),
                          budget: formatMoney(budget.amount, { cents: false }),
                        })}
                      </span>
                      <ProgressBar
                        className="mt-1.5"
                        value={budget.amount > 0 ? (spent / budget.amount) * 100 : 100}
                        tone={tone}
                        label={t("{category} budget used", { category: t(budget.category) })}
                      />
                    </>
                  }
                  trailing={
                    <span
                      className={cn(
                        "num shrink-0 text-sm font-medium",
                        over ? "text-negative" : tone === "caution" ? "text-caution" : "text-foreground"
                      )}
                    >
                      {over
                        ? t("{amount} over", { amount: formatMoney(spent - budget.amount, { cents: false }) })
                        : t("{amount} left", { amount: formatMoney(budget.amount - spent, { cents: false }) })}
                    </span>
                  }
                />
              );
            })}
            {addRow}
          </List>
        )}
      </PageSection>

      {setAsideBudgets.length > 0 && (
        <PageSection aria-labelledby="budget-set-aside">
          <SectionHeader id="budget-set-aside" title={t("Set aside")} count={setAsideBudgets.length} />
          <List>
            {setAsideBudgets.map((budget) => {
              const saved = sumBy(monthlyTransactions, budget.category, ["Savings", "Investment"]);
              const toGo = budget.amount - saved;
              return (
                <ListRow
                  key={budget.id ?? budget.category}
                  role="listitem"
                  onSelect={() => setSheetTarget({ kind: "edit", budget })}
                  leading={<CategoryIcon category={budget.category} />}
                  title={t(budget.category)}
                  meta={
                    <>
                      <span className="num">
                        {t("{saved} of {budget} put aside", {
                          saved: formatMoney(saved, { cents: false }),
                          budget: formatMoney(budget.amount, { cents: false }),
                        })}
                      </span>
                      <ProgressBar
                        className="mt-1.5"
                        value={budget.amount > 0 ? (saved / budget.amount) * 100 : 0}
                        tone={toGo <= 0 ? "positive" : "primary"}
                        label={t("{category} put aside", { category: t(budget.category) })}
                      />
                    </>
                  }
                  trailing={
                    <span className={cn("num shrink-0 text-sm font-medium", toGo <= 0 ? "text-positive" : "text-foreground")}>
                      {toGo <= 0 ? t("Reached") : t("{amount} to go", { amount: formatMoney(toGo, { cents: false }) })}
                    </span>
                  }
                />
              );
            })}
          </List>
        </PageSection>
      )}

      <BudgetAmountSheet
        target={sheetTarget}
        onClose={() => setSheetTarget(null)}
        onSave={saveAmount}
        onRemove={removeBudget}
      />
      <TemplateSheets
        sheet={templateSheet}
        onClose={() => setTemplateSheet(null)}
        templates={templateStore.templates}
        currentTotal={budgets.reduce((sum, budget) => sum + budget.amount, 0)}
        currentCount={budgets.length}
        onApply={applyTemplate}
        onSave={saveTemplate}
        onDelete={deleteTemplate}
      />
    </PageStack>
  );
};

export default Budget;
