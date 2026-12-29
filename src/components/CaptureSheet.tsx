import React, { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Timestamp } from "firebase/firestore";
import { Trash2 } from "lucide-react";
import { auth } from "../firebaseConfig";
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
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { AmountInput, parseAmount } from "@/components/ui/amount-input";
import { DateChips } from "@/components/ui/date-chips";
import { CategoryPicker } from "@/components/ui/category-picker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { CATEGORIES } from "@/lib/categories";
import { formatMoney, toDate } from "@/lib/format";
import { formatDateKey, parseDateKey } from "@/lib/tasks";
import { readPreference, recordCategoryUse, sortByUse, writePreference } from "@/lib/preferences";
import { addTransaction, replaceTransaction } from "@/lib/transactionActions";
import { buildNewTask, createPreviewId, saveNewTask } from "@/lib/taskActions";
import { TaskItem, Transaction } from "../types/types";

export type CaptureMode = "Expense" | "Income" | "Saving" | "Task";
type SavingType = "Savings" | "Investment";

const MODE_KEY = "capture-mode";

interface CaptureSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  todayDateKey: string;
  tasks: TaskItem[];
  isPreview: boolean;
  /** When set, the sheet edits this transaction instead of creating one. */
  editing?: Transaction | null;
  onTransactionSaved: (transaction: Transaction, previous?: Transaction) => void;
  onTaskSaved: (task: TaskItem) => void;
  onDeleteTransaction?: (transaction: Transaction) => void;
}

const modeForType = (type: Transaction["type"]): CaptureMode =>
  type === "Savings" || type === "Investment" ? "Saving" : type;

/**
 * One sheet for every capture: expense, income, savings or a task.
 * Money: type the amount and a description, then tap a category to save.
 */
const CaptureSheet: React.FC<CaptureSheetProps> = ({
  open,
  onOpenChange,
  todayDateKey,
  tasks,
  isPreview,
  editing,
  onTransactionSaved,
  onTaskSaved,
  onDeleteTransaction,
}) => {
  const t = useT();
  const toast = useToast();
  const isEditing = Boolean(editing);
  const [mode, setMode] = useState<CaptureMode>(() => readPreference<CaptureMode>(MODE_KEY, "Expense"));
  const [savingType, setSavingType] = useState<SavingType>("Savings");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string | undefined>();
  const [dateKey, setDateKey] = useState(todayDateKey);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskToday, setTaskToday] = useState(true);
  const [taskDue, setTaskDue] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // isSaving has not rendered yet when a second tap lands in the same tick.
  const savingRef = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLInputElement>(null);

  const todayRef = useRef(todayDateKey);

  // An untouched "today" date follows the calendar past midnight while the sheet is open.
  useEffect(() => {
    const previousToday = todayRef.current;
    todayRef.current = todayDateKey;
    setDateKey((current) => (current === previousToday ? todayDateKey : current));
  }, [todayDateKey]);

  // Reset the form each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setError(null);
    setIsSaving(false);
    if (editing) {
      setMode(modeForType(editing.type));
      if (editing.type === "Savings" || editing.type === "Investment") setSavingType(editing.type);
      setAmount(String(editing.amount));
      setDescription(editing.description);
      setCategory(editing.category);
      setDateKey(formatDateKey(toDate(editing.date)));
      return;
    }
    setMode(readPreference<CaptureMode>(MODE_KEY, "Expense"));
    setAmount("");
    setDescription("");
    setCategory(undefined);
    setDateKey(todayRef.current);
    setTaskTitle("");
    setTaskToday(true);
    setTaskDue("");
  }, [editing, open]);

  const transactionType: Transaction["type"] =
    mode === "Saving" ? savingType : mode === "Task" ? "Expense" : mode;

  const categories = useMemo(
    () => (isEditing ? CATEGORIES[transactionType] : sortByUse(CATEGORIES[transactionType])),
    // Re-sort only when the sheet opens or the type changes, so tiles never jump under a finger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactionType, open, isEditing]
  );

  const changeMode = (next: string) => {
    if (!next) return;
    setMode(next as CaptureMode);
    setCategory(undefined);
    setError(null);
    if (!isEditing) writePreference(MODE_KEY, next);
  };

  const saveTransaction = async (chosenCategory: string | undefined) => {
    const parsed = parseAmount(amount);
    if (parsed <= 0) {
      setError(t("Enter an amount."));
      amountRef.current?.focus();
      return;
    }
    if (!description.trim()) {
      setError(t("Add a description."));
      descriptionRef.current?.focus();
      return;
    }
    if (!chosenCategory || !CATEGORIES[transactionType].includes(chosenCategory)) {
      setError(t("Pick a category."));
      return;
    }

    const user = auth.currentUser;
    if (!user && !isPreview) return;

    const transaction: Transaction = {
      id: editing?.id ?? Date.now().toString(),
      amount: Math.round(parsed * 100) / 100,
      description: description.trim(),
      category: chosenCategory,
      type: transactionType,
      date: Timestamp.fromDate(parseDateKey(dateKey)),
    };

    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    try {
      if (user) {
        if (editing) await replaceTransaction(user.uid, editing, transaction);
        else await addTransaction(user.uid, transaction);
      }
      if (!editing) recordCategoryUse(chosenCategory);
      onTransactionSaved(transaction, editing ?? undefined);
      onOpenChange(false);
      toast({
        message: editing
          ? t("Changes saved")
          : t("Saved {amount} · {category}", {
              amount: formatMoney(transaction.amount),
              category: t(chosenCategory),
            }),
      });
    } catch (saveError) {
      console.error("Could not save transaction:", saveError);
      setError(t("Could not save. Check your connection and try again."));
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleCategory = (next: string) => {
    setCategory(next);
    setError(null);
    // The category tap is the save action once amount and description are filled.
    if (!isEditing && parseAmount(amount) > 0 && description.trim()) {
      void saveTransaction(next);
    } else if (!isEditing && parseAmount(amount) <= 0) {
      amountRef.current?.focus();
    } else if (!isEditing) {
      descriptionRef.current?.focus();
    }
  };

  const saveTask = async () => {
    if (!taskTitle.trim()) {
      setError(t("Add a task title."));
      return;
    }
    const user = auth.currentUser;
    if (!user && !isPreview) return;

    const draft = buildNewTask(
      { title: taskTitle, addToToday: taskToday, dueDate: taskDue || null },
      tasks,
      todayDateKey
    );
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    try {
      const id = user ? await saveNewTask(user.uid, draft) : createPreviewId("task");
      onTaskSaved({ ...draft, id });
      onOpenChange(false);
      toast({ message: taskToday ? t("Added to Today") : t("Task added") });
    } catch (saveError) {
      console.error("Could not save task:", saveError);
      setError(t("Could not save. Check your connection and try again."));
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (mode === "Task") void saveTask();
    else void saveTransaction(category);
  };

  const tomorrowKey = useMemo(() => {
    const date = parseDateKey(todayDateKey);
    date.setDate(date.getDate() + 1);
    return formatDateKey(date);
  }, [todayDateKey]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby="capture-description">
        <form onSubmit={handleSubmit} noValidate className="flex flex-col">
          <DialogHeader>
            <DialogTitle>{isEditing ? t("Edit entry") : t("New entry")}</DialogTitle>
            <DialogDescription id="capture-description" className="sr-only">
              {t("Record money or add a task.")}
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            <ToggleGroup type="single" value={mode} onValueChange={changeMode} aria-label={t("Entry type")}>
              <ToggleGroupItem value="Expense">{t("Expense")}</ToggleGroupItem>
              <ToggleGroupItem value="Income">{t("Income")}</ToggleGroupItem>
              <ToggleGroupItem value="Saving">{t("Saving")}</ToggleGroupItem>
              {!isEditing && <ToggleGroupItem value="Task">{t("Task")}</ToggleGroupItem>}
            </ToggleGroup>

            {mode === "Task" ? (
              <>
                <Field label={t("Task")} htmlFor="capture-task-title">
                  <Input
                    id="capture-task-title"
                    autoFocus
                    value={taskTitle}
                    onChange={(event) => setTaskTitle(event.target.value)}
                    placeholder={t("What needs doing?")}
                    enterKeyHint="done"
                    aria-invalid={Boolean(error)}
                  />
                </Field>
                <label className="flex min-h-11 items-center gap-3 text-base">
                  <Checkbox checked={taskToday} onCheckedChange={(checked) => setTaskToday(checked === true)} />
                  {t("Do it today")}
                </label>
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium text-muted-foreground">{t("Due")}</span>
                  <ToggleGroup
                    type="single"
                    value={taskDue === "" ? "none" : taskDue === todayDateKey ? "today" : taskDue === tomorrowKey ? "tomorrow" : "none"}
                    onValueChange={(value) => {
                      if (!value) return;
                      setTaskDue(value === "today" ? todayDateKey : value === "tomorrow" ? tomorrowKey : "");
                    }}
                    aria-label={t("Due")}
                  >
                    <ToggleGroupItem value="none">{t("No date")}</ToggleGroupItem>
                    <ToggleGroupItem value="today">{t("Today")}</ToggleGroupItem>
                    <ToggleGroupItem value="tomorrow">{t("Tomorrow")}</ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </>
            ) : (
              <>
                <AmountInput
                  ref={amountRef}
                  size="lg"
                  autoFocus={!isEditing}
                  value={amount}
                  onValueChange={(value) => {
                    setAmount(value);
                    setError(null);
                  }}
                  aria-label={t("Amount")}
                  enterKeyHint="next"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      descriptionRef.current?.focus();
                    }
                  }}
                />
                <Input
                  ref={descriptionRef}
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setError(null);
                  }}
                  placeholder={t("What was it for?")}
                  aria-label={t("Description")}
                  enterKeyHint="done"
                  autoComplete="off"
                />
                <DateChips value={dateKey} todayDateKey={todayDateKey} onChange={setDateKey} />
                {mode === "Saving" && (
                  <ToggleGroup
                    type="single"
                    value={savingType}
                    onValueChange={(value) => {
                      if (value) {
                        setSavingType(value as SavingType);
                        setCategory(undefined);
                      }
                    }}
                    aria-label={t("Saving type")}
                  >
                    <ToggleGroupItem value="Savings">{t("Savings")}</ToggleGroupItem>
                    <ToggleGroupItem value="Investment">{t("Investment")}</ToggleGroupItem>
                  </ToggleGroup>
                )}
                <CategoryPicker categories={categories} value={category} onSelect={handleCategory} />
                {!isEditing && (
                  <p className="text-center text-sm text-subtle">{t("Tap a category to save")}</p>
                )}
              </>
            )}

            {error && (
              <p role="alert" className="text-sm text-negative">
                {error}
              </p>
            )}
          </DialogBody>

          <DialogFooter>
            {isEditing && editing && onDeleteTransaction && (
              <Button
                variant="ghost"
                className="text-negative hover:text-negative"
                onClick={() => {
                  onOpenChange(false);
                  onDeleteTransaction(editing);
                }}
              >
                <Trash2 />
                {t("Delete")}
              </Button>
            )}
            {(isEditing || mode === "Task" || category) && (
              <Button type="submit" disabled={isSaving} className="w-full sm:w-auto">
                {isEditing ? t("Save changes") : mode === "Task" ? t("Add task") : t("Save")}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CaptureSheet;
