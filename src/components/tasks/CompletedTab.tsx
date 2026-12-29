import React, { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { List } from "@/components/ui/list-row";
import { PageSection, PageStack } from "@/components/ui/page";
import { SectionHeader } from "@/components/ui/section-header";
import { formatDate } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { formatDateKey, parseDateKey } from "@/lib/tasks";
import { TaskItem } from "@/types/types";
import { addDaysToKey } from "./taskUi";
import { TaskRow } from "./TaskRow";
import { useTasksWorkspace } from "./TasksContext";

/** Completed tasks grouped by the day they were finished, newest first. */
export const CompletedTab: React.FC<{ onOpenToday: () => void }> = ({ onOpenToday }) => {
  const { t, locale } = useLanguage();
  const { lists, todayDateKey } = useTasksWorkspace();

  const days = useMemo(() => {
    const byDay = new Map<string, TaskItem[]>();
    lists.completed.forEach((task) => {
      const key = task.completedAt?.toDate ? formatDateKey(task.completedAt.toDate()) : "";
      byDay.set(key, [...(byDay.get(key) ?? []), task]);
    });
    return [...byDay.entries()];
  }, [lists.completed]);

  if (lists.completed.length === 0) {
    return (
      <div className="rounded-lg border bg-surface">
        <EmptyState
          title={t("Nothing completed yet")}
          action={
            <Button variant="outline" size="sm" onClick={onOpenToday}>
              {t("Go to Today")}
            </Button>
          }
        />
      </div>
    );
  }

  const dayTitle = (key: string) => {
    if (!key) return t("Earlier");
    if (key === todayDateKey) return t("Today");
    if (key === addDaysToKey(todayDateKey, -1)) return t("Yesterday");
    return formatDate(parseDateKey(key), "weekdayDay", locale);
  };

  return (
    <PageStack>
      {days.map(([key, dayTasks]) => (
        <PageSection key={key || "earlier"} aria-labelledby={`completed-${key || "earlier"}`}>
          <SectionHeader id={`completed-${key || "earlier"}`} title={dayTitle(key)} count={dayTasks.length} />
          <List>
            {dayTasks.map((task) => (
              <TaskRow key={task.id} task={task} variant="completed" />
            ))}
          </List>
        </PageSection>
      ))}
    </PageStack>
  );
};
