import { createContext, useContext } from "react";
import { TaskItem } from "@/types/types";
import { TaskActions } from "./useTaskActions";
import { TaskGroupsApi } from "./useTaskGroups";
import { TaskLists } from "./useTaskLists";

export interface TasksWorkspaceContextValue {
  todayDateKey: string;
  tasks: TaskItem[];
  lists: TaskLists;
  actions: TaskActions;
  groups: TaskGroupsApi;
  /** Opens the edit sheet for a task. */
  editTask: (task: TaskItem) => void;
  /** Opens group management. */
  openGroups: () => void;
}

export const TasksWorkspaceContext = createContext<TasksWorkspaceContextValue | null>(null);

export const useTasksWorkspace = (): TasksWorkspaceContextValue => {
  const value = useContext(TasksWorkspaceContext);
  if (!value) throw new Error("useTasksWorkspace must be used inside TasksWorkspace");
  return value;
};
