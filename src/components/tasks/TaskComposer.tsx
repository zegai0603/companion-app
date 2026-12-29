import { FormEvent, forwardRef, useRef, useState } from "react";
import { CalendarDays, Check, Folder, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { DueChoice, chipClass, chipOff, chipOn } from "./DueChoice";
import { GroupDot } from "./GroupBits";
import { formatDateChoice } from "./taskUi";
import { useTasksWorkspace } from "./TasksContext";

const NO_GROUP = "none";

/**
 * One field and Enter. The chips under it set Today placement, a due date and
 * a group; repeat and notes are edited afterwards in the task sheet.
 */
export const TaskComposer = forwardRef<HTMLInputElement, { defaultToday: boolean }>(({ defaultToday }, ref) => {
  const { t, locale } = useLanguage();
  const toast = useToast();
  const { todayDateKey, actions, groups, openGroups } = useTasksWorkspace();
  const [title, setTitle] = useState("");
  const [addToToday, setAddToToday] = useState(defaultToday);
  const [dueDate, setDueDate] = useState("");
  const [groupId, setGroupId] = useState<string>(NO_GROUP);
  const [dueOpen, setDueOpen] = useState(false);
  const group = groupId === NO_GROUP ? null : groups.groupsById.get(groupId) ?? null;

  // State has not cleared yet on a second submit in the same tick.
  const submitting = useRef(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || submitting.current) return;
    submitting.current = true;
    setTitle("");
    // Released once the cleared title renders; holding it for the save would block offline adds.
    setTimeout(() => { submitting.current = false; }, 0);
    const saved = await actions.createTask({
      title: trimmed,
      addToToday,
      dueDate: dueDate || null,
      groupId: group?.id ?? null,
    });
    if (!saved) {
      setTitle(trimmed);
      return;
    }
    if (addToToday !== defaultToday) {
      toast({ message: addToToday ? t("Added to Today") : t("Added to All tasks") });
    }
    setAddToToday(defaultToday);
    setDueDate("");
    setGroupId(NO_GROUP);
  };

  return (
    <form onSubmit={submit} className="rounded-lg border bg-surface" aria-label={t("New task")}>
      <div className="flex min-h-14 items-center gap-3 pl-4 pr-2">
        <Plus className="h-[22px] w-[22px] shrink-0 text-subtle" aria-hidden="true" />
        <input
          ref={ref}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={t("Add a task")}
          aria-label={t("Add a task")}
          enterKeyHint="done"
          autoComplete="off"
          className="h-11 min-w-0 flex-1 bg-transparent text-base placeholder:text-subtle focus:outline-none"
        />
        {title.trim() && (
          <Button type="submit" size="sm">
            {t("Add")}
          </Button>
        )}
      </div>
      <div className="scrollbar-none flex gap-2 overflow-x-auto px-4 pb-3">
        <button
          type="button"
          aria-pressed={addToToday}
          onClick={() => setAddToToday((current) => !current)}
          className={cn(chipClass, addToToday ? chipOn : chipOff)}
        >
          {addToToday && <Check aria-hidden="true" />}
          {t("Today")}
        </button>

        <Popover open={dueOpen} onOpenChange={setDueOpen}>
          <PopoverTrigger asChild>
            <button type="button" className={cn(chipClass, dueDate ? chipOn : chipOff)}>
              <CalendarDays aria-hidden="true" />
              {dueDate ? t("Due {date}", { date: formatDateChoice(dueDate, todayDateKey, t, locale) }) : t("Due")}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))]">
            <DueChoice
              value={dueDate}
              todayDateKey={todayDateKey}
              onChange={(value) => {
                setDueDate(value);
                if (value === "" || value.length === 10) setDueOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>

        {groups.groups.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={cn(chipClass, group ? chipOn : chipOff, "max-w-[12rem]")}>
                {group ? <GroupDot color={group.colorToken} /> : <Folder aria-hidden="true" />}
                <span className="truncate">{group ? group.name : t("Group")}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup value={groupId} onValueChange={setGroupId}>
                <DropdownMenuRadioItem value={NO_GROUP}>{t("No group")}</DropdownMenuRadioItem>
                {groups.groups.map((option) => (
                  <DropdownMenuRadioItem key={option.id} value={option.id}>
                    <GroupDot color={option.colorToken} className="mr-2" />
                    <span className="truncate">{option.name}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={openGroups}>{t("Manage groups")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </form>
  );
});
TaskComposer.displayName = "TaskComposer";
