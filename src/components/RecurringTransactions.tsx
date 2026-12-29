import React, { useMemo, useState } from "react";
import { collection, deleteDoc, deleteField, doc, setDoc, Timestamp, updateDoc } from "firebase/firestore";
import { Plus } from "lucide-react";
import { auth, db } from "../firebaseConfig";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { List, ListRow } from "@/components/ui/list-row";
import { PageSection } from "@/components/ui/page";
import { SectionHeader } from "@/components/ui/section-header";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n";
import { CategoryIcon } from "@/lib/categories";
import { formatDate, formatMoney } from "@/lib/format";
import { formatDateKey, parseDateKey } from "@/lib/tasks";
import { queueWrite } from "@/lib/localSaves";
import { cn } from "@/lib/utils";
import RecurringSheet, { RecurringRuleData } from "./money/RecurringSheet";
import { describeSchedule, getNextRunDate } from "./money/recurringSchedule";
import { RecurringTransaction } from "../types/types";

interface RecurringTransactionsProps {
  /** Live-subscribed by the shell. */
  recurringTransactions: RecurringTransaction[];
  /** Applies changes locally in preview, where nothing is written. */
  onRecurringTransactionsChange: React.Dispatch<React.SetStateAction<RecurringTransaction[]>>;
  todayDateKey: string;
  isPreview: boolean;
}

/** Rules the shell posts to the ledger on their day (daily, weekly, monthly or yearly). */
const RecurringTransactions: React.FC<RecurringTransactionsProps> = ({
  recurringTransactions,
  onRecurringTransactionsChange,
  todayDateKey,
  isPreview,
}) => {
  const { t, locale } = useLanguage();
  const toast = useToast();
  const [editing, setEditing] = useState<RecurringTransaction | null>(null);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const uid = isPreview ? undefined : auth.currentUser?.uid;

  const today = parseDateKey(todayDateKey);
  const tomorrowKey = formatDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));

  const rules = useMemo(
    () =>
      recurringTransactions
        .map((rule) => ({ rule, next: getNextRunDate(rule, parseDateKey(todayDateKey)) }))
        .sort((first, second) => (first.next?.getTime() ?? Infinity) - (second.next?.getTime() ?? Infinity)),
    [recurringTransactions, todayDateKey]
  );

  const openSheet = (rule: RecurringTransaction | null) => {
    setEditing(rule);
    setIsSheetOpen(true);
  };

  const saveRule = async (data: RecurringRuleData) => {
    if (!uid) {
      onRecurringTransactionsChange((current) =>
        editing
          ? current.map((rule) => (rule.id === editing.id ? { ...data, id: rule.id, lastAdded: rule.lastAdded } : rule))
          : [...current, { ...data, id: `preview-recurring-${Date.now()}`, lastAdded: null }]
      );
    } else if (editing?.id) {
      const { lastAdded } = editing;
      const yesterday = Timestamp.fromDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));
      // A new schedule starts today: it must not post its past days, nor today twice.
      const rescheduled = (["frequency", "dayOfWeek", "dayOfMonth", "monthOfYear"] as const).some((key) => data[key] !== editing[key]);
      queueWrite(updateDoc(doc(db, "users", uid, "recurringTransactions", editing.id), {
        ...data,
        ...(rescheduled && lastAdded && lastAdded.seconds < yesterday.seconds && { lastAdded: yesterday }),
        dayOfWeek: data.dayOfWeek ?? deleteField(),
        dayOfMonth: data.dayOfMonth ?? deleteField(),
        monthOfYear: data.monthOfYear ?? deleteField(),
      }));
    } else {
      queueWrite(setDoc(doc(collection(db, "users", uid, "recurringTransactions")), { ...data, lastAdded: null }));
    }
    toast({ message: editing ? t("Changes saved") : t("Rule added") });
  };

  const restoreRule = (rule: RecurringTransaction) => {
    const { id, ...data } = rule;
    if (!uid || !id) {
      onRecurringTransactionsChange((current) => (current.some((entry) => entry.id === id) ? current : [...current, rule]));
      return;
    }
    try {
      queueWrite(setDoc(doc(db, "users", uid, "recurringTransactions", id), data));
    } catch (error) {
      console.error("Could not restore recurring rule:", error);
      toast({ message: t("Could not save. Check your connection and try again."), tone: "negative" });
    }
  };

  const deleteRule = (rule: RecurringTransaction) => {
    try {
      if (uid && rule.id) queueWrite(deleteDoc(doc(db, "users", uid, "recurringTransactions", rule.id)));
      else onRecurringTransactionsChange((current) => current.filter((entry) => entry.id !== rule.id));
    } catch (error) {
      console.error("Could not delete recurring rule:", error);
      toast({ message: t("Could not delete. Check your connection and try again."), tone: "negative" });
      return;
    }
    toast({
      message: t("Deleted {name}", { name: rule.description }),
      action: { label: t("Undo"), onAction: () => restoreRule(rule) },
    });
  };

  const nextLabel = (next: Date | null) => {
    if (!next) return null;
    const key = formatDateKey(next);
    const date = key === todayDateKey ? t("Today") : key === tomorrowKey ? t("Tomorrow") : formatDate(next, "day", locale);
    return t("Next {date}", { date });
  };

  const addButton = (
    <Button variant="outline" size="sm" onClick={() => openSheet(null)}>
      <Plus />
      {t("Add rule")}
    </Button>
  );

  return (
    <PageSection aria-labelledby="recurring-title">
      <SectionHeader
        id="recurring-title"
        title={t("Recurring")}
        count={recurringTransactions.length}
        action={recurringTransactions.length > 0 ? addButton : undefined}
      />
      {rules.length === 0 ? (
        <div className="rounded-lg border bg-surface">
          <EmptyState
            title={t("No recurring rules")}
            description={t("Rules add rent, pay and subscriptions to the ledger on their day, so you never log them by hand.")}
            action={addButton}
          />
        </div>
      ) : (
        <List>
          {rules.map(({ rule, next }) => {
            const isIncome = rule.type === "Income";
            const isTransfer = rule.type === "Savings" || rule.type === "Investment";
            const meta = [
              describeSchedule(rule, t, locale),
              rule.type === "Expense" ? null : t(rule.type),
              nextLabel(next),
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <ListRow
                key={rule.id}
                role="listitem"
                onSelect={() => openSheet(rule)}
                leading={<CategoryIcon category={rule.category} />}
                title={rule.description || t(rule.category)}
                meta={meta}
                trailing={
                  <span className={cn("num shrink-0 text-base font-medium", isIncome ? "text-positive" : "text-foreground")}>
                    {isTransfer
                      ? formatMoney(rule.amount)
                      : formatMoney(isIncome ? rule.amount : -rule.amount, { sign: "always" })}
                  </span>
                }
              />
            );
          })}
        </List>
      )}

      <RecurringSheet
        open={isSheetOpen}
        onOpenChange={setIsSheetOpen}
        rule={editing}
        todayDateKey={todayDateKey}
        onSave={saveRule}
        onDelete={deleteRule}
      />
    </PageSection>
  );
};

export default RecurringTransactions;
