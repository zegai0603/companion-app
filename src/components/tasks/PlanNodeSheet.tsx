import React, { FormEvent, useEffect, useState } from "react";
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
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { i18nKey, useT } from "@/lib/i18n";
import { TaskItem, TaskPlanNodeType } from "@/types/types";
import { GroupDot } from "./GroupBits";
import { useTasksWorkspace } from "./TasksContext";

export type PlanSheetState =
  | { mode: "create"; nodeType: TaskPlanNodeType; parent: TaskItem | null }
  | { mode: "edit"; task: TaskItem };

const NO_GROUP = "none";

interface Values {
  title: string;
  startDate: string;
  dueDate: string;
  groupId: string;
  note: string;
}

const CREATE_TITLES: Record<TaskPlanNodeType, string> = {
  plan: i18nKey("New plan"),
  branch: i18nKey("New branch"),
  task: i18nKey("New step"),
  milestone: i18nKey("New milestone"),
};

const EDIT_TITLES: Record<TaskPlanNodeType, string> = {
  plan: i18nKey("Edit plan"),
  branch: i18nKey("Edit branch"),
  task: i18nKey("Edit step"),
  milestone: i18nKey("Edit milestone"),
};

const PLACEHOLDERS: Record<TaskPlanNodeType, string> = {
  plan: i18nKey("e.g. Six-month emergency buffer"),
  branch: i18nKey("e.g. Open a savings account"),
  task: i18nKey("e.g. Compare account rates"),
  milestone: i18nKey("e.g. First $1,000 saved"),
};

const SUBMIT_LABELS: Record<TaskPlanNodeType, string> = {
  plan: i18nKey("Create plan"),
  branch: i18nKey("Add branch"),
  task: i18nKey("Add step"),
  milestone: i18nKey("Add milestone"),
};

const initialValues = (state: PlanSheetState | null): Values => {
  if (!state) return { title: "", startDate: "", dueDate: "", groupId: NO_GROUP, note: "" };
  if (state.mode === "edit") {
    const { task } = state;
    return {
      title: task.title,
      startDate: task.startDate ?? "",
      dueDate: task.dueDate ?? "",
      groupId: task.groupId ?? NO_GROUP,
      note: task.note ?? "",
    };
  }
  return { title: "", startDate: "", dueDate: "", groupId: state.parent?.groupId ?? NO_GROUP, note: "" };
};

/** Creates or edits a plan, branch, step or milestone. Milestones need a date. */
export const PlanNodeSheet: React.FC<{ state: PlanSheetState | null; onClose: () => void }> = ({ state, onClose }) => {
  const t = useT();
  const { actions, groups } = useTasksWorkspace();
  const [values, setValues] = useState<Values>(() => initialValues(state));
  const [error, setError] = useState<{ field: "title" | "date"; message: string } | null>(null);
  const nodeType: TaskPlanNodeType = state ? (state.mode === "edit" ? state.task.planNodeType ?? "task" : state.nodeType) : "plan";
  const isMilestone = nodeType === "milestone";

  useEffect(() => {
    setValues(initialValues(state));
    setError(null);
  }, [state]);

  const update = (patch: Partial<Values>) => {
    setValues((current) => ({ ...current, ...patch }));
    setError(null);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!state) return;
    if (!values.title.trim()) {
      setError({ field: "title", message: t("Add a title.") });
      return;
    }
    if (isMilestone && !values.dueDate && !values.startDate) {
      setError({ field: "date", message: t("Milestone needs a date.") });
      return;
    }
    const groupId = values.groupId === NO_GROUP ? null : values.groupId;
    if (state.mode === "edit") {
      onClose();
      actions.save(state.task, {
        title: values.title.trim(),
        note: values.note.trim(),
        startDate: values.startDate || null,
        dueDate: isMilestone ? values.dueDate || values.startDate || null : values.dueDate || null,
        groupId,
      });
      return;
    }
    // Saves on this device at once and closes in the same event, so a second tap cannot create a copy.
    const failure = actions.createPlanNode(nodeType, { ...values, groupId }, state.parent);
    if (failure) setError({ field: "title", message: t(failure) });
    else onClose();
  };

  return (
    <Dialog open={Boolean(state)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {state && (
          <form onSubmit={submit} className="flex flex-col">
            <DialogHeader>
              <DialogTitle>{t(state.mode === "edit" ? EDIT_TITLES[nodeType] : CREATE_TITLES[nodeType])}</DialogTitle>
              {state.mode === "create" && state.parent ? (
                <DialogDescription>{t("In {name}", { name: state.parent.title })}</DialogDescription>
              ) : (
                <DialogDescription className="sr-only">{t("Plans hold branches, steps and dated milestones.")}</DialogDescription>
              )}
            </DialogHeader>
            <DialogBody>
              <Field label={t("Title")} htmlFor="plan-node-title" error={error?.field === "title" ? error.message : null}>
                <Input
                  id="plan-node-title"
                  autoFocus
                  value={values.title}
                  placeholder={t(PLACEHOLDERS[nodeType])}
                  aria-invalid={error?.field === "title"}
                  onChange={(event) => update({ title: event.target.value })}
                />
              </Field>
              {isMilestone ? (
                <Field label={t("Milestone date")} htmlFor="plan-node-due" error={error?.field === "date" ? error.message : null}>
                  <DatePicker
                    id="plan-node-due"
                    value={values.dueDate}
                    aria-invalid={error?.field === "date"}
                    onChange={(dueDate) => update({ dueDate })}
                  />
                </Field>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("Start date")} htmlFor="plan-node-start">
                    <DatePicker id="plan-node-start" compact clearable value={values.startDate} max={values.dueDate || undefined} onChange={(startDate) => update({ startDate })} />
                  </Field>
                  <Field label={t("Target date")} htmlFor="plan-node-due">
                    <DatePicker id="plan-node-due" compact clearable value={values.dueDate} min={values.startDate || undefined} onChange={(dueDate) => update({ dueDate })} />
                  </Field>
                </div>
              )}
              {groups.groups.length > 0 && (
                <Field label={t("Group")} htmlFor="plan-node-group">
                  <Select value={values.groupId} onValueChange={(groupId) => update({ groupId })}>
                    <SelectTrigger id="plan-node-group">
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
              )}
              <Field label={t("Note")} htmlFor="plan-node-note">
                <Textarea id="plan-node-note" value={values.note} placeholder={t("Optional detail")} onChange={(event) => update({ note: event.target.value })} />
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" onClick={onClose}>
                {t("Cancel")}
              </Button>
              <Button type="submit">{state.mode === "edit" ? t("Save changes") : t(SUBMIT_LABELS[nodeType])}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
