import React, { useCallback, useMemo, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/lib/i18n";
import { usePreference } from "@/lib/preferences";
import { TaskGroup, TaskItem } from "@/types/types";
import { AllTab } from "./tasks/AllTab";
import { CompletedTab } from "./tasks/CompletedTab";
import { GroupsSheet } from "./tasks/GroupsSheet";
import { PlanTab } from "./tasks/PlanTab";
import { TaskEditSheet } from "./tasks/TaskEditSheet";
import { TasksWorkspaceContext, TasksWorkspaceContextValue } from "./tasks/TasksContext";
import { TodayTab } from "./tasks/TodayTab";
import { isTaskTab, TaskTab } from "./tasks/taskUi";
import { useTaskActions } from "./tasks/useTaskActions";
import { useTaskGroups } from "./tasks/useTaskGroups";
import { useTaskLists } from "./tasks/useTaskLists";
import { useTaskWrites } from "./tasks/useTaskWrites";

interface TasksWorkspaceProps {
  todayDateKey: string;
  /** Live tasks from the shell's Firestore listener, or preview data. */
  tasks: TaskItem[];
  /** No Firebase user: every write stays local through onTasksChange. */
  isPreview: boolean;
  /** Preview groups; live mode subscribes to users/{uid}/taskGroups here. */
  previewTaskGroups?: TaskGroup[];
  /** Optimistic local updates (live mode too). */
  onTasksChange: (update: (tasks: TaskItem[]) => TaskItem[]) => void;
}

/**
 * The Tasks destination: Today, All, Plan and Completed subtabs with their
 * counts. Data rules live in the hooks under ./tasks; the views only render.
 */
const TasksWorkspace: React.FC<TasksWorkspaceProps> = ({
  todayDateKey,
  tasks,
  isPreview,
  previewTaskGroups,
  onTasksChange,
}) => {
  const t = useT();
  const [storedTab, setTab] = usePreference<TaskTab>("tasks-tab", "today");
  const tab = isTaskTab(storedTab) ? storedTab : "today";
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [groupsOpen, setGroupsOpen] = useState(false);

  const writes = useTaskWrites(isPreview, onTasksChange);
  const lists = useTaskLists(tasks, todayDateKey);
  const actions = useTaskActions(tasks, lists, todayDateKey, writes);
  const groups = useTaskGroups(isPreview, previewTaskGroups, tasks, onTasksChange);

  const editTask = useCallback((task: TaskItem) => setEditing(task), []);
  const openGroups = useCallback(() => setGroupsOpen(true), []);
  const context = useMemo<TasksWorkspaceContextValue>(
    () => ({ todayDateKey, tasks, lists, actions, groups, editTask, openGroups }),
    [actions, editTask, groups, lists, openGroups, tasks, todayDateKey]
  );

  const counts: Record<TaskTab, number> = {
    today: lists.today.length,
    all: lists.backlog.length,
    plan: lists.planRoots.length,
    completed: lists.completed.length,
  };
  const labels: Record<TaskTab, string> = {
    today: t("Today"),
    all: t("All"),
    plan: t("Plan"),
    completed: t("Completed"),
  };

  return (
    <TasksWorkspaceContext.Provider value={context}>
      <Tabs value={tab} onValueChange={(value) => isTaskTab(value) && setTab(value)} className="flex flex-col gap-4 sm:gap-6">
        <TabsList aria-label={t("Task views")}>
          {(Object.keys(labels) as TaskTab[]).map((key) => (
            <TabsTrigger key={key} value={key}>
              {labels[key]}
              <span className="num font-normal text-subtle">{counts[key]}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="today">
          <TodayTab onOpenAll={() => setTab("all")} />
        </TabsContent>
        <TabsContent value="all">
          <AllTab />
        </TabsContent>
        <TabsContent value="plan">
          <PlanTab />
        </TabsContent>
        <TabsContent value="completed">
          <CompletedTab onOpenToday={() => setTab("today")} />
        </TabsContent>
      </Tabs>
      <TaskEditSheet task={editing} onClose={() => setEditing(null)} />
      <GroupsSheet open={groupsOpen} onOpenChange={setGroupsOpen} />
    </TasksWorkspaceContext.Provider>
  );
};

export default TasksWorkspace;
