import { useCallback, useMemo } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import { Timestamp } from "firebase/firestore";
import { useToast } from "@/components/ui/toast";
import { i18nKey, useT } from "@/lib/i18n";
import {
  buildReorderedTaskUpdates,
  getOrderedPlanNodes,
  getPlanDescendants,
  getPlanNodeDepth,
  TaskOrderField,
} from "@/lib/tasks";
import {
  buildNewTask,
  completedTaskPatch,
  createPreviewId,
  NewTaskInput,
  restoreTaskPatch,
  saveNewTask,
} from "@/lib/taskActions";
import { TaskItem, TaskPlanNodeType } from "@/types/types";
import { getNextPlanOrder, nextTodayOrder } from "./taskUi";
import { TaskLists } from "./useTaskLists";
import { TaskWrites } from "./useTaskWrites";

export interface PlanNodeValues {
  title: string;
  note: string;
  startDate: string;
  dueDate: string;
  groupId: string | null;
}

const SAVE_ERROR = i18nKey("Could not save. Check your connection and try again.");

/**
 * Task operations with optimistic updates, Undo toasts and plain-language
 * failures. Data shapes and ordering rules match the earlier workspace.
 */
export const useTaskActions = (
  tasks: TaskItem[],
  lists: TaskLists,
  todayDateKey: string,
  writes: TaskWrites
) => {
  const t = useT();
  const toast = useToast();

  // Writes apply on this device at once; a later server refusal is reported globally and undone by the snapshot.
  const patchOne = useCallback(
    (task: TaskItem, updates: Partial<TaskItem>): boolean => {
      if (!task.id) return false;
      writes.patchTasks([{ id: task.id, updates }]);
      return true;
    },
    [writes]
  );

  const complete = useCallback(
    (task: TaskItem) => {
      if (patchOne(task, completedTaskPatch(task, todayDateKey))) {
        toast({
          message: t("Completed “{title}”", { title: task.title }),
          action: { label: t("Undo"), onAction: () => patchOne(task, restoreTaskPatch(task)) },
        });
      }
    },
    [patchOne, t, toast, todayDateKey]
  );

  const reopen = useCallback(
    (task: TaskItem) => {
      const reopened = { status: "incomplete", completedAt: null, nextRecurringDueDate: null } as const;
      if (patchOne(task, reopened)) {
        toast({
          message: t("Restored “{title}”", { title: task.title }),
          action: { label: t("Undo"), onAction: () => patchOne(task, restoreTaskPatch(task)) },
        });
      }
    },
    [patchOne, t, toast]
  );

  /** Deletes a task, or a plan item with everything under it. Undo recreates the same documents. */
  const remove = useCallback(
    async (task: TaskItem) => {
      if (!task.id) return;
      const removed = [task, ...(task.planNodeType ? getPlanDescendants(task, lists.planNodes) : [])];
      const ids = removed.map((item) => item.id).filter((id): id is string => Boolean(id));
      try {
        await writes.deleteTasks(ids);
        toast({
          message: t("Deleted {name}", { name: task.title }),
          action: {
            label: t("Undo"),
            onAction: () => writes.createTasks(removed.map((item) => ({ ...item }))),
          },
        });
      } catch (error) {
        console.error("Could not delete task:", error);
        writes.upsertLocal(removed);
        toast({ message: t("Could not delete. Check your connection and try again."), tone: "negative" });
      }
    },
    [lists.planNodes, t, toast, writes]
  );

  const addToToday = useCallback(
    (task: TaskItem) => {
      if (task.todayDateKey === todayDateKey) return;
      if (patchOne(task, { todayDateKey, todayOrder: nextTodayOrder(lists.today) })) {
        toast({ message: t("Added to Today") });
      }
    },
    [lists.today, patchOne, t, toast, todayDateKey]
  );

  const removeFromToday = useCallback(
    (task: TaskItem) => {
      if (task.todayDateKey !== todayDateKey) return;
      // The mark keeps a task that is due soon from being added again today.
      if (patchOne(task, { todayDateKey: null, todayOrder: null, autoTodayPromotedForDate: todayDateKey })) {
        toast({ message: t("Moved out of Today") });
      }
    },
    [patchOne, t, toast, todayDateKey]
  );

  const save = useCallback(
    (task: TaskItem, updates: Partial<TaskItem>) => {
      if (patchOne(task, updates)) toast({ message: t("Changes saved") });
    },
    [patchOne, t, toast]
  );

  const reorder = useCallback(
    (
      ordered: TaskItem[],
      visible: TaskItem[],
      field: TaskOrderField,
      activeId: string,
      overId: string
    ) => {
      const visibleIds = visible.map((task) => task.id).filter((id): id is string => Boolean(id));
      const updates = buildReorderedTaskUpdates(ordered, visibleIds, activeId, overId, field);
      writes.patchTasks(
        updates.map((update) => ({ id: update.id, updates: { [field]: update.order } as Partial<TaskItem> }))
      );
    },
    [writes]
  );

  /** New backlog tasks go to the top of All; new Today tasks go to the end of Today. */
  const createTask = useCallback(
    async (input: NewTaskInput): Promise<boolean> => {
      const draft = buildNewTask(input, tasks, todayDateKey);
      try {
        const uid = writes.getUid();
        const id = uid ? await saveNewTask(uid, draft) : createPreviewId("task");
        writes.upsertLocal([{ ...draft, id }]);
        return true;
      } catch (error) {
        console.error("Could not add task:", error);
        toast({ message: t(SAVE_ERROR), tone: "negative" });
        return false;
      }
    },
    [t, tasks, toast, todayDateKey, writes]
  );

  /** Returns an error message key, or null when the plan item was created. */
  const createPlanNode = useCallback(
    (nodeType: TaskPlanNodeType, values: PlanNodeValues, parent: TaskItem | null): string | null => {
      const title = values.title.trim();
      if (!title) return i18nKey("Add a title.");
      if (nodeType === "milestone" && !values.dueDate && !values.startDate) return i18nKey("Milestone needs a date.");
      const planDepth = (parent ? getPlanNodeDepth(parent) : -1) + 1;
      if (planDepth > 2) return i18nKey("Plans support three levels.");

      const isRoot = nodeType === "plan";
      const id = writes.newId(isRoot ? "plan" : nodeType);
      const now = Timestamp.now();
      const parentTaskId = isRoot ? null : parent?.id ?? null;
      const planId = isRoot ? id : parent?.planId ?? parent?.id ?? id;
      const siblings = lists.planNodes.filter((task) =>
        isRoot ? task.planNodeType === "plan" : task.planId === planId && task.parentTaskId === parentTaskId
      );
      const draft: TaskItem & { id: string } = {
        id,
        title,
        status: "incomplete",
        groupId: values.groupId,
        note: values.note.trim(),
        startDate: values.startDate || null,
        dueDate: nodeType === "milestone" ? values.dueDate || values.startDate : values.dueDate || null,
        repeatRule: null,
        todayDateKey: null,
        backlogOrder: 0,
        todayOrder: null,
        planNodeType: nodeType,
        planId,
        parentTaskId,
        planDepth,
        planOrder: getNextPlanOrder(siblings),
        completedAt: null,
        nextRecurringDueDate: null,
        createdAt: now,
        updatedAt: now,
      };
      writes.createTasks([draft]);
      return null;
    },
    [lists.planNodes, writes]
  );

  const movePlanNode = useCallback(
    (task: TaskItem, direction: "up" | "down") => {
      const siblings = getOrderedPlanNodes(
        lists.planNodes.filter((candidate) =>
          task.planNodeType === "plan"
            ? candidate.planNodeType === "plan"
            : candidate.planId === task.planId && candidate.parentTaskId === task.parentTaskId
        )
      );
      const index = siblings.findIndex((candidate) => candidate.id === task.id);
      const target = direction === "up" ? index - 1 : index + 1;
      if (index === -1 || target < 0 || target >= siblings.length) return;
      writes.patchTasks(
        arrayMove(siblings, index, target)
          .filter((candidate): candidate is TaskItem & { id: string } => Boolean(candidate.id))
          .map((candidate, order) => ({ id: candidate.id, updates: { planOrder: order } }))
      );
    },
    [lists.planNodes, writes]
  );

  return useMemo(
    () => ({
      complete,
      reopen,
      remove,
      addToToday,
      removeFromToday,
      save,
      reorder,
      createTask,
      createPlanNode,
      movePlanNode,
    }),
    [addToToday, complete, createPlanNode, createTask, movePlanNode, remove, removeFromToday, reopen, reorder, save]
  );
};

export type TaskActions = ReturnType<typeof useTaskActions>;
