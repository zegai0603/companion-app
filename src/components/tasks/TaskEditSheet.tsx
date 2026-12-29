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
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import { getNextRecurringDueDate } from "@/lib/tasks";
import { TaskItem, TaskRepeatFrequency } from "@/types/types";
import { DueChoice } from "./DueChoice";
import { GroupDot } from "./GroupBits";
import { REPEAT_OPTIONS } from "./taskUi";
import { useTasksWorkspace } from "./TasksContext";

const NO_GROUP = "none";
const NO_REPEAT = "none";

interface FormValues {
  title: string;
  dueDate: string;
  dueTime: string;
  groupId: string;
  repeat: TaskRepeatFrequency | typeof NO_REPEAT;
  note: string;
}

const valuesFor = (task: TaskItem): FormValues => ({
  title: task.title,
  dueDate: task.dueDate ?? "",
  dueTime: task.dueTime ?? "",
  groupId: task.groupId ?? NO_GROUP,
  repeat: task.repeatRule?.frequency ?? NO_REPEAT,
  note: task.note ?? "",
});

/** Edits a task's title, due date, reminder time, group, repeat and note. */
export const TaskEditSheet: React.FC<{ task: TaskItem | null; onClose: () => void }> = ({ task, onClose }) => {
  const t = useT();
  const { todayDateKey, actions, groups } = useTasksWorkspace();
  const [values, setValues] = useState<FormValues | null>(task ? valuesFor(task) : null);
  const [error, setError] = useState<string | null>(null);
  const isPlanItem = Boolean(task?.planNodeType);

  useEffect(() => {
    setValues(task ? valuesFor(task) : null);
    setError(null);
  }, [task]);

  const update = (patch: Partial<FormValues>) => setValues((current) => (current ? { ...current, ...patch } : current));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!task || !values) return;
    const title = values.title.trim();
    if (!title) {
      setError(t("Add a task title."));
      return;
    }
    const dueDate = values.dueDate || null;
    const repeatRule = !isPlanItem && dueDate && values.repeat !== NO_REPEAT ? { frequency: values.repeat } : null;
    const updates: Partial<TaskItem> = {
      title,
      note: values.note.trim(),
      dueDate,
      // A reminder time needs a due date; the task trigger keeps nextReminderAt in step.
      dueTime: dueDate && values.dueTime ? values.dueTime : null,
      groupId: values.groupId === NO_GROUP ? null : values.groupId,
    };
    if (!isPlanItem) {
      updates.repeatRule = repeatRule;
      updates.nextRecurringDueDate =
        task.status === "completed" && dueDate && repeatRule
          ? getNextRecurringDueDate(dueDate, repeatRule.frequency, todayDateKey)
          : repeatRule
            ? task.nextRecurringDueDate
            : null;
    }
    onClose();
    actions.save(task, updates);
  };

  return (
    <Dialog open={Boolean(task)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {task && values && (
          <form onSubmit={submit} className="flex flex-col">
            <DialogHeader>
              <DialogTitle>{t("Edit task")}</DialogTitle>
              <DialogDescription className="sr-only">{t("Change the title, due date, group, repeat or note.")}</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <Field label={t("Task")} htmlFor="task-edit-title" error={error}>
                <Input
                  id="task-edit-title"
                  autoFocus
                  value={values.title}
                  aria-invalid={Boolean(error)}
                  onChange={(event) => {
                    update({ title: event.target.value });
                    setError(null);
                  }}
                />
              </Field>

              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-muted-foreground">{t("Due date")}</span>
                <DueChoice
                  value={values.dueDate}
                  todayDateKey={todayDateKey}
                  onChange={(dueDate) => update(dueDate ? { dueDate } : { dueDate, dueTime: "", repeat: NO_REPEAT })}
                />
              </div>

              <Field label={t("Reminder time")} htmlFor="task-edit-time" hint={t("Sent to Telegram at this time. Setting one without a due date sets it to today.")}>
                <Input
                  id="task-edit-time"
                  type="time"
                  value={values.dueTime}
                  onChange={(event) => {
                    const dueTime = event.target.value;
                    update(dueTime && !values.dueDate ? { dueTime, dueDate: todayDateKey } : { dueTime });
                  }}
                />
              </Field>

              <Field label={t("Group")} htmlFor="task-edit-group">
                <Select value={values.groupId} onValueChange={(groupId) => update({ groupId })}>
                  <SelectTrigger id="task-edit-group">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_GROUP}>{t("No group")}</SelectItem>
                    {groups.groups.map((group) => (
                      <SelectItem key={group.id} value={group.id}>
                        <span className="flex items-center gap-2">
                          <GroupDot color={group.colorToken} />
                          {group.name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              {!isPlanItem && (
                <Field label={t("Repeat")} htmlFor="task-edit-repeat" hint={t("Repeats from the due date. Picking a repeat without one sets it to today.")}>
                  <Select
                    value={values.repeat}
                    onValueChange={(repeat) =>
                      update({
                        repeat: repeat as FormValues["repeat"],
                        dueDate: repeat !== NO_REPEAT && !values.dueDate ? todayDateKey : values.dueDate,
                      })
                    }
                  >
                    <SelectTrigger id="task-edit-repeat">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_REPEAT}>{t("Does not repeat")}</SelectItem>
                      {REPEAT_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {t(option.label)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}

              <Field label={t("Note")} htmlFor="task-edit-note">
                <Textarea
                  id="task-edit-note"
                  value={values.note}
                  placeholder={t("Optional detail")}
                  onChange={(event) => update({ note: event.target.value })}
                />
              </Field>
            </DialogBody>
            <DialogFooter className="sm:justify-between">
              <Button
                variant="ghost"
                className="text-negative hover:text-negative"
                onClick={() => {
                  onClose();
                  void actions.remove(task);
                }}
              >
                <Trash2 />
                {t("Delete")}
              </Button>
              <Button type="submit">{t("Save changes")}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
