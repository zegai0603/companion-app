import React, { forwardRef } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarMinus,
  CalendarPlus,
  GripVertical,
  ListTree,
  MoreHorizontal,
  Pencil,
  Repeat2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ListRow } from "@/components/ui/list-row";
import { useLanguage } from "@/lib/i18n";
import { parseDateKey } from "@/lib/tasks";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TaskItem } from "@/types/types";
import { GroupDot } from "./GroupBits";
import {
  formatDueLabel,
  getTaskUrgency,
  URGENCY_EDGE,
  URGENCY_ROW_CLASS,
  URGENCY_TEXT_CLASS,
} from "./taskUi";
import { useTasksWorkspace } from "./TasksContext";

export type TaskRowVariant = "today" | "backlog" | "completed";

const edgeClass = {
  negative: "before:bg-negative",
  caution: "before:bg-caution",
};

export interface TaskRowProps extends React.HTMLAttributes<HTMLDivElement> {
  task: TaskItem;
  variant: TaskRowVariant;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  /** dnd-kit attributes and listeners for the drag handle. */
  handleProps?: React.HTMLAttributes<HTMLButtonElement>;
  isDragging?: boolean;
}

/** Due chip text, group dot and name, repeat and plan path on one line. */
const TaskMeta: React.FC<{ task: TaskItem; variant: TaskRowVariant }> = ({ task, variant }) => {
  const { t, locale } = useLanguage();
  const { todayDateKey, groups, lists } = useTasksWorkspace();
  const group = task.groupId ? groups.groupsById.get(task.groupId) ?? null : null;
  const planPath = task.id ? lists.planPathById.get(task.id) ?? null : null;
  const urgency = getTaskUrgency(task, todayDateKey);
  const parts: React.ReactNode[] = [];

  if (variant === "completed") {
    if (task.repeatRule && task.nextRecurringDueDate) {
      parts.push(
        <span key="next">
          {t("Next due {date}", { date: formatDate(parseDateKey(task.nextRecurringDueDate), "day", locale) })}
        </span>
      );
    }
  } else if (task.dueDate) {
    parts.push(
      <span key="due" className={URGENCY_TEXT_CLASS[urgency]}>
        {formatDueLabel(task.dueDate, todayDateKey, t, locale)}
      </span>
    );
  }
  if (planPath) {
    parts.push(
      <span key="plan" aria-label={t("Plan path {path}", { path: planPath })}>
        <ListTree className="mr-1 inline h-3.5 w-3.5 align-text-bottom" aria-hidden="true" />
        {planPath}
      </span>
    );
  }
  if (group) {
    // Plan steps already name their plan, so their group shows as a swatch only.
    parts.push(
      <span key="group" className="inline-flex min-w-0 items-center gap-1.5 align-middle">
        <GroupDot color={group.colorToken} />
        {planPath ? <span className="sr-only">{group.name}</span> : <span className="truncate">{group.name}</span>}
      </span>
    );
  }
  if (task.repeatRule && variant !== "completed") {
    parts.push(<Repeat2 key="repeat" className="inline h-3.5 w-3.5 align-middle" aria-label={t("Repeats")} />);
  }
  if (parts.length === 0) return null;
  return (
    <>
      {parts.map((part, index) => (
        <React.Fragment key={index}>
          {index > 0 && <span aria-hidden="true" className="px-1.5 text-subtle">·</span>}
          {part}
        </React.Fragment>
      ))}
    </>
  );
};

/**
 * One task: round check that completes at once (Undo in the toast), the title
 * and one meta line (tap to edit), an optional drag handle and an overflow menu.
 */
export const TaskRow = forwardRef<HTMLDivElement, TaskRowProps>(
  ({ task, variant, onMoveUp, onMoveDown, handleProps, isDragging, className, ...props }, ref) => {
    const { t } = useLanguage();
    const { todayDateKey, actions, editTask } = useTasksWorkspace();
    const urgency = getTaskUrgency(task, todayDateKey);
    const edge = URGENCY_EDGE[urgency];
    const completed = variant === "completed";
    const inToday = task.todayDateKey === todayDateKey;

    return (
      <div
        ref={ref}
        role="listitem"
        data-task-row=""
        data-urgency={urgency}
        className={cn(
          "relative flex items-center",
          URGENCY_ROW_CLASS[urgency] || "bg-surface",
          edge && "before:absolute before:inset-y-2 before:left-0 before:z-10 before:w-[3px] before:rounded-r-full before:content-['']",
          edge && edgeClass[edge],
          isDragging && "z-20 shadow-elevated",
          className
        )}
        {...props}
      >
        <span className="flex shrink-0 items-center pl-4">
          <Checkbox
            checked={completed}
            aria-label={
              completed ? t("Restore “{title}”", { title: task.title }) : t("Complete “{title}”", { title: task.title })
            }
            onCheckedChange={() => void (completed ? actions.reopen(task) : actions.complete(task))}
          />
        </span>
        <ListRow
          className="min-w-0 flex-1 bg-transparent pl-3 pr-1 hover:bg-transparent"
          onSelect={() => editTask(task)}
          aria-haspopup="dialog"
          title={
            <span data-task-title="" className={cn(completed && "text-muted-foreground line-through")}>
              {task.title}
            </span>
          }
          meta={<TaskMeta task={task} variant={variant} />}
        />
        {handleProps && (
          <button
            type="button"
            aria-label={t("Reorder “{title}”", { title: task.title })}
            className="flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded text-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
            {...handleProps}
          >
            <GripVertical className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="mr-1 shrink-0 text-muted-foreground"
              aria-label={t("More actions for “{title}”", { title: task.title })}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {completed ? (
              <DropdownMenuItem onSelect={() => void actions.reopen(task)}>
                <RotateCcw />
                {t("Restore")}
              </DropdownMenuItem>
            ) : (
              <>
                <DropdownMenuItem onSelect={() => editTask(task)}>
                  <Pencil />
                  {t("Edit")}
                </DropdownMenuItem>
                {inToday ? (
                  <DropdownMenuItem onSelect={() => void actions.removeFromToday(task)}>
                    <CalendarMinus />
                    {t("Remove from Today")}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => void actions.addToToday(task)}>
                    <CalendarPlus />
                    {t("Add to Today")}
                  </DropdownMenuItem>
                )}
                {(onMoveUp || onMoveDown) && <DropdownMenuSeparator />}
                {onMoveUp && (
                  <DropdownMenuItem onSelect={onMoveUp}>
                    <ArrowUp />
                    {t("Move up")}
                  </DropdownMenuItem>
                )}
                {onMoveDown && (
                  <DropdownMenuItem onSelect={onMoveDown}>
                    <ArrowDown />
                    {t("Move down")}
                  </DropdownMenuItem>
                )}
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-negative focus:text-negative [&>svg]:text-negative" onSelect={() => void actions.remove(task)}>
              <Trash2 />
              {t("Delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }
);
TaskRow.displayName = "TaskRow";
