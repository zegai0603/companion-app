import { useEffect, useMemo, useRef, useState } from "react";
import {
  getOrderedPlanNodes,
  getOrderedTasks,
  getPlanPathLabel,
  isPlanNode,
  isRegularTask,
  isTodayVisibleTask,
  normalizeTasksForToday,
} from "@/lib/tasks";
import { TaskItem } from "@/types/types";
import { TaskWrites } from "./useTaskWrites";

/** Every list the workspace shows, derived once from the shell's task array. */
export const useTaskLists = (tasks: TaskItem[], todayDateKey: string) =>
  useMemo(() => {
    const today = getOrderedTasks(
      tasks.filter((task) => isTodayVisibleTask(task, todayDateKey)),
      "todayOrder"
    );
    const backlog = getOrderedTasks(
      tasks.filter(
        (task) =>
          isRegularTask(task) && task.status === "incomplete" && task.todayDateKey !== todayDateKey
      ),
      "backlogOrder"
    );
    const completed = tasks
      .filter((task) => isRegularTask(task) && task.status === "completed")
      .sort(
        (first, second) =>
          (second.completedAt?.toMillis?.() ?? 0) - (first.completedAt?.toMillis?.() ?? 0)
      );
    const planNodes = getOrderedPlanNodes(tasks.filter(isPlanNode));
    const planNodesById = new Map(
      planNodes
        .filter((task): task is TaskItem & { id: string } => Boolean(task.id))
        .map((task) => [task.id, task])
    );
    const planRoots = planNodes.filter((task) => task.planNodeType === "plan");
    const planPathById = new Map(
      planNodes
        .filter((task): task is TaskItem & { id: string } => Boolean(task.id))
        .map((task) => [task.id, getPlanPathLabel(task, planNodesById)])
    );
    return { today, backlog, completed, planNodes, planNodesById, planRoots, planPathById };
  }, [tasks, todayDateKey]);

export type TaskLists = ReturnType<typeof useTaskLists>;

/**
 * Runs `normalizeTasksForToday` for the shell, once the list is known to be current: a list from
 * before the app slept would undo what the morning job or another device has since put in Today.
 */
export const useTaskNormalization = (
  tasks: TaskItem[],
  todayDateKey: string,
  writes: TaskWrites,
  isCurrent: boolean
): void => {
  // Patches apply locally first, so the next run normally finds nothing left.
  // A later check covers the shell replacing the list in the same render batch.
  const [recheck, setRecheck] = useState(0);
  const attempts = useRef(0);
  useEffect(() => {
    if (!isCurrent) return;
    const patches = normalizeTasksForToday(tasks, todayDateKey);
    if (patches.length === 0) {
      attempts.current = 0;
      return;
    }
    if (attempts.current >= 3) return;
    attempts.current += 1;
    writes.patchTasks(patches);
    const timer = window.setTimeout(() => setRecheck((value) => value + 1), 100);
    return () => window.clearTimeout(timer);
  }, [isCurrent, recheck, tasks, todayDateKey, writes]);
};
