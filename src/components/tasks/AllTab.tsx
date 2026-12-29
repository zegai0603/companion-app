import React, { useRef } from "react";
import { Folder } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageStack } from "@/components/ui/page";
import { useT } from "@/lib/i18n";
import { usePreference } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { TaskItem } from "@/types/types";
import { chipClass, chipOff, chipOn } from "./DueChoice";
import { GroupDot } from "./GroupBits";
import { SortableTaskList } from "./SortableTaskList";
import { TaskComposer } from "./TaskComposer";
import { useTasksWorkspace } from "./TasksContext";

const ALL = "all";
const NO_GROUP = "ungrouped";

/**
 * All: every open task that is not in Today, newest captures on top, with a
 * group filter. Reordering a filtered view keeps hidden tasks in place.
 */
export const AllTab: React.FC = () => {
  const t = useT();
  const { lists, groups, openGroups } = useTasksWorkspace();
  const composerRef = useRef<HTMLInputElement>(null);
  const [storedFilter, setFilter] = usePreference<string>("tasks-group-filter", ALL);
  const filter =
    storedFilter === ALL || storedFilter === NO_GROUP || groups.groupsById.has(storedFilter) ? storedFilter : ALL;

  const matches = (task: TaskItem) =>
    filter === ALL ? true : filter === NO_GROUP ? !task.groupId : task.groupId === filter;
  const visible = lists.backlog.filter(matches);
  const filters = [
    { value: ALL, label: t("All"), color: null },
    ...groups.groups.map((group) => ({ value: group.id, label: group.name, color: group.colorToken })),
    { value: NO_GROUP, label: t("No group"), color: null },
  ];

  return (
    <PageStack>
      <TaskComposer ref={composerRef} defaultToday={false} />

      <div className="flex items-center gap-2">
        {groups.groups.length > 0 ? (
          <div role="radiogroup" aria-label={t("Filter by group")} className="scrollbar-none flex min-w-0 flex-1 gap-2 overflow-x-auto">
            {filters.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={filter === option.value}
                onClick={() => setFilter(option.value)}
                className={cn(chipClass, "max-w-[11rem]", filter === option.value ? chipOn : chipOff)}
              >
                {option.color && <GroupDot color={option.color} />}
                <span className="truncate">{option.label}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">{t("Sort tasks into groups like Work or Home.")}</p>
        )}
        <Button variant="ghost" size="sm" className="shrink-0" onClick={openGroups}>
          <Folder />
          {t("Groups")}
        </Button>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-lg border bg-surface">
          {filter === ALL ? (
            <EmptyState
              title={t("No open tasks")}
              action={
                <Button variant="outline" size="sm" onClick={() => composerRef.current?.focus()}>
                  {t("Add a task")}
                </Button>
              }
            />
          ) : (
            <EmptyState
              title={t("No open tasks in this group")}
              action={
                <Button variant="outline" size="sm" onClick={() => setFilter(ALL)}>
                  {t("Show all")}
                </Button>
              }
            />
          )}
        </div>
      ) : (
        <SortableTaskList ordered={lists.backlog} visible={visible} field="backlogOrder" variant="backlog" />
      )}
    </PageStack>
  );
};
