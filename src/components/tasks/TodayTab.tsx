import React from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageStack } from "@/components/ui/page";
import { useT } from "@/lib/i18n";
import { SortableTaskList } from "./SortableTaskList";
import { TaskComposer } from "./TaskComposer";
import { useTasksWorkspace } from "./TasksContext";

/** Today: the composer adds straight to Today, then the day's list in its own order. */
export const TodayTab: React.FC<{ onOpenAll: () => void }> = ({ onOpenAll }) => {
  const t = useT();
  const { lists } = useTasksWorkspace();

  return (
    <PageStack>
      <TaskComposer defaultToday />
      {lists.today.length === 0 ? (
        <div className="rounded-lg border bg-surface">
          <EmptyState
            title={t("Nothing planned for today")}
            action={
              <Button variant="outline" size="sm" onClick={onOpenAll}>
                {t("Pick from All tasks")}
              </Button>
            }
          />
        </div>
      ) : (
        <SortableTaskList ordered={lists.today} visible={lists.today} field="todayOrder" variant="today" />
      )}
    </PageStack>
  );
};
