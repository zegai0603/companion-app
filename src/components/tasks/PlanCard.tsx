import React, { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarMinus,
  CalendarPlus,
  Check,
  ChevronDown,
  Diamond,
  GitBranch,
  MoreHorizontal,
  Pencil,
  Plus,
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
import { ProgressBar } from "@/components/ui/progress-bar";
import { useLanguage } from "@/lib/i18n";
import {
  canPlanNodeMoveToToday,
  getOrderedPlanNodes,
  getPlanDescendants,
  getPlanNodeDepth,
  getPlanProgressSummary,
} from "@/lib/tasks";
import { cn } from "@/lib/utils";
import { TaskItem } from "@/types/types";
import { GroupDot } from "./GroupBits";
import { PlanSheetState } from "./PlanNodeSheet";
import { formatDateChoice, formatDueLabel, getTaskUrgency, isPlanStep, PlanChildType, URGENCY_TEXT_CLASS } from "./taskUi";
import { useTasksWorkspace } from "./TasksContext";

type OpenSheet = (state: PlanSheetState) => void;

const railItem =
  "relative before:absolute before:bottom-0 before:left-[21px] before:top-0 before:w-px before:bg-border before:content-[''] last:before:bottom-auto last:before:h-7";

/** Overflow actions for any plan item. */
const PlanNodeMenu: React.FC<{ task: TaskItem; index: number; count: number; openSheet: OpenSheet }> = ({
  task,
  index,
  count,
  openSheet,
}) => {
  const { t } = useLanguage();
  const { actions, todayDateKey } = useTasksWorkspace();
  const depth = getPlanNodeDepth(task);
  const canHaveChildren = task.planNodeType === "plan" || task.planNodeType === "branch";
  const add = (nodeType: PlanChildType) => openSheet({ mode: "create", nodeType, parent: task });
  const done = task.status === "completed";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={t("More actions for “{title}”", { title: task.title })}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canHaveChildren && depth < 2 && (
          <>
            {depth === 0 && (
              <DropdownMenuItem onSelect={() => add("branch")}>
                <GitBranch />
                {t("Add branch")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => add("task")}>
              <Plus />
              {t("Add step")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => add("milestone")}>
              <Diamond />
              {t("Add milestone")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {canPlanNodeMoveToToday(task) &&
          (task.todayDateKey === todayDateKey ? (
            <DropdownMenuItem onSelect={() => void actions.removeFromToday(task)}>
              <CalendarMinus />
              {t("Remove from Today")}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => void actions.addToToday(task)}>
              <CalendarPlus />
              {t("Add to Today")}
            </DropdownMenuItem>
          ))}
        <DropdownMenuItem onSelect={() => openSheet({ mode: "edit", task })}>
          <Pencil />
          {t("Edit")}
        </DropdownMenuItem>
        {canHaveChildren && (
          <DropdownMenuItem onSelect={() => void (done ? actions.reopen(task) : actions.complete(task))}>
            {done ? <RotateCcw /> : <Check />}
            {done ? t("Reopen") : t("Mark done")}
          </DropdownMenuItem>
        )}
        {index > 0 && (
          <DropdownMenuItem onSelect={() => void actions.movePlanNode(task, "up")}>
            <ArrowUp />
            {t("Move up")}
          </DropdownMenuItem>
        )}
        {index < count - 1 && (
          <DropdownMenuItem onSelect={() => void actions.movePlanNode(task, "down")}>
            <ArrowDown />
            {t("Move down")}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-negative focus:text-negative [&>svg]:text-negative" onSelect={() => void actions.remove(task)}>
          <Trash2 />
          {t("Delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** A step or milestone on the rail: the check is the marker; milestones are diamonds. */
const PlanStepRow: React.FC<{
  task: TaskItem;
  index: number;
  count: number;
  isNext: boolean;
  openSheet: OpenSheet;
}> = ({ task, index, count, isNext, openSheet }) => {
  const { t, locale } = useLanguage();
  const { actions, todayDateKey } = useTasksWorkspace();
  const isMilestone = task.planNodeType === "milestone";
  const done = task.status === "completed";
  const urgency = getTaskUrgency(task, todayDateKey);
  const meta: React.ReactNode[] = [];
  if (isNext) meta.push(<span key="next" className="font-medium text-primary">{t("Next")}</span>);
  if (isMilestone) meta.push(<span key="type">{t("Milestone")}</span>);
  if (task.dueDate) {
    meta.push(
      <span key="due" className={done ? undefined : URGENCY_TEXT_CLASS[urgency]}>
        {done ? formatDateChoice(task.dueDate, todayDateKey, t, locale) : formatDueLabel(task.dueDate, todayDateKey, t, locale)}
      </span>
    );
  } else if (task.startDate) {
    meta.push(<span key="start">{t("Starts {date}", { date: formatDateChoice(task.startDate, todayDateKey, t, locale) })}</span>);
  }
  if (task.todayDateKey === todayDateKey && !done) meta.push(<span key="today" className="text-primary">{t("In Today")}</span>);

  return (
    <li className={cn(railItem, "flex items-center")} data-plan-step={task.planNodeType} data-next={isNext || undefined}>
      <span className="relative z-10 flex h-14 w-11 shrink-0 items-center justify-center">
        <Checkbox
          checked={done}
          aria-label={done ? t("Restore “{title}”", { title: task.title }) : t("Complete “{title}”", { title: task.title })}
          onCheckedChange={() => void (done ? actions.reopen(task) : actions.complete(task))}
          className={cn(isMilestone && "h-[18px] w-[18px] rotate-45 rounded-sm [&_svg]:-rotate-45")}
        />
      </span>
      <button
        type="button"
        onClick={() => openSheet({ mode: "edit", task })}
        className={cn(
          "min-w-0 flex-1 rounded-md px-2 py-2 text-left transition-colors hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isNext && "bg-primary-soft hover:bg-primary-soft"
        )}
      >
        <span className={cn("block truncate text-base", isMilestone && "font-medium", done && "text-muted-foreground line-through")}>
          {task.title}
        </span>
        {meta.length > 0 && (
          <span className="mt-0.5 block truncate text-sm text-muted-foreground">
            {meta.map((part, partIndex) => (
              <React.Fragment key={partIndex}>
                {partIndex > 0 && <span aria-hidden="true" className="px-1.5 text-subtle">·</span>}
                {part}
              </React.Fragment>
            ))}
          </span>
        )}
      </button>
      <PlanNodeMenu task={task} index={index} count={count} openSheet={openSheet} />
    </li>
  );
};

/**
 * One long-term plan: title, progress and the next step, then a vertical
 * rail of branches, steps and milestones in plan order.
 */
export const PlanCard: React.FC<{
  root: TaskItem;
  index: number;
  count: number;
  expanded: boolean;
  onToggle: () => void;
  openSheet: OpenSheet;
}> = ({ root, index, count, expanded, onToggle, openSheet }) => {
  const { t, locale } = useLanguage();
  const { lists, groups, todayDateKey } = useTasksWorkspace();
  const nodes = lists.planNodes;
  const descendants = useMemo(() => getPlanDescendants(root, nodes), [nodes, root]);
  const progress = getPlanProgressSummary(descendants);
  const group = root.groupId ? groups.groupsById.get(root.groupId) ?? null : null;
  const childrenOf = (parent: TaskItem) => getOrderedPlanNodes(nodes.filter((task) => task.parentTaskId === parent.id));
  const children = childrenOf(root);

  // The next step is the earliest-dated open step, then the first open one in plan order.
  const next = useMemo(() => {
    const open = descendants.filter((task) => isPlanStep(task) && task.status === "incomplete");
    const dated = open
      .filter((task) => task.dueDate || task.startDate)
      .sort((first, second) => (first.dueDate ?? first.startDate ?? "").localeCompare(second.dueDate ?? second.startDate ?? ""));
    return dated[0] ?? open[0] ?? null;
  }, [descendants]);

  const summary = [
    t("{done} of {total} done", { done: progress.completed, total: progress.total }),
    root.dueDate ? t("Target {date}", { date: formatDateChoice(root.dueDate, todayDateKey, t, locale) }) : null,
  ].filter(Boolean);
  const titleId = `plan-${root.id}-title`;

  return (
    <article data-testid="plan-root-card" aria-labelledby={titleId} className="rounded-lg border bg-surface">
      <div className="flex items-start gap-1 py-3 pl-4 pr-1">
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="text-base font-semibold">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={onToggle}
              className="-ml-1 flex min-h-11 w-full items-center gap-2 rounded px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronDown aria-hidden="true" className={cn("h-[18px] w-[18px] shrink-0 text-subtle transition-transform", !expanded && "-rotate-90")} />
              <span className={cn("min-w-0 truncate", root.status === "completed" && "text-muted-foreground line-through")}>{root.title}</span>
            </button>
          </h3>
          <p className="num flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            {group && <GroupDot color={group.colorToken} />}
            <span className="truncate">{summary.join(" · ")}</span>
          </p>
          <ProgressBar
            className="mt-2"
            value={progress.percent}
            tone={progress.total > 0 && progress.completed === progress.total ? "positive" : "primary"}
            label={t("Progress for {title}", { title: root.title })}
          />
          {!expanded && next && (
            <p className="mt-2 truncate text-sm">
              <span className="font-medium text-primary">{t("Next")}</span>
              <span aria-hidden="true" className="px-1.5 text-subtle">·</span>
              {next.title}
            </p>
          )}
        </div>
        <PlanNodeMenu task={root} index={index} count={count} openSheet={openSheet} />
      </div>

      {expanded && (
        <div className="border-t px-2 pb-2 pt-1" data-testid="plan-timeline">
          {children.length === 0 ? (
            <div className="flex flex-col items-start gap-2 px-2 py-3">
              <p className="text-sm text-muted-foreground">{t("No steps yet.")}</p>
              <Button variant="outline" size="sm" onClick={() => openSheet({ mode: "create", nodeType: "task", parent: root })}>
                <Plus />
                {t("Add step")}
              </Button>
            </div>
          ) : (
            <ol aria-label={t("Plan steps")}>
              {children.map((child, childIndex) =>
                child.planNodeType === "branch" ? (
                  <li key={child.id} className={railItem} data-plan-branch="">
                    <div className="flex items-center">
                      <span className="relative z-10 flex h-14 w-11 shrink-0 items-center justify-center">
                        <span aria-hidden="true" className="h-3 w-3 rounded-sm border-2 border-subtle bg-surface" />
                      </span>
                      <button
                        type="button"
                        onClick={() => openSheet({ mode: "edit", task: child })}
                        className="min-w-0 flex-1 rounded-md px-2 py-2 text-left hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className={cn("block truncate text-base font-semibold", child.status === "completed" && "text-muted-foreground line-through")}>
                          {child.title}
                        </span>
                        <span className="num mt-0.5 block truncate text-sm text-muted-foreground">
                          {(() => {
                            const branchProgress = getPlanProgressSummary(getPlanDescendants(child, nodes));
                            return t("{done} of {total} done", { done: branchProgress.completed, total: branchProgress.total });
                          })()}
                        </span>
                      </button>
                      <PlanNodeMenu task={child} index={childIndex} count={children.length} openSheet={openSheet} />
                    </div>
                    {childrenOf(child).length > 0 && (
                      <ol className="pl-6">
                        {childrenOf(child).map((step, stepIndex, steps) => (
                          <PlanStepRow key={step.id} task={step} index={stepIndex} count={steps.length} isNext={step.id === next?.id} openSheet={openSheet} />
                        ))}
                      </ol>
                    )}
                  </li>
                ) : (
                  <PlanStepRow key={child.id} task={child} index={childIndex} count={children.length} isNext={child.id === next?.id} openSheet={openSheet} />
                )
              )}
            </ol>
          )}
        </div>
      )}
    </article>
  );
};
