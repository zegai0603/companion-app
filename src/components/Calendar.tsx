import React, { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext, DragEndEvent, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
} from "@dnd-kit/core";
import { CalendarSync, ChevronLeft, ChevronRight, MoreHorizontal, Plus, Search, Upload, X } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { List, ListRow } from "@/components/ui/list-row";
import { PageSection, PageStack } from "@/components/ui/page";
import { SectionHeader } from "@/components/ui/section-header";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useToast } from "@/components/ui/toast";
import EventEditor, {
  calendarErrorText, eventDotClass, newEvent, SeriesChoice, SeriesScopeDialog, timeLabel,
} from "@/components/calendar/EventEditor";
import { connectGoogleCalendar, disconnectGoogleCalendar, useGoogleCalendarStatus } from "@/lib/googleCalendar";
import { i18nKey, useLanguage } from "@/lib/i18n";
import { readPreference, writePreference } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import {
  addDays, addMonths, dayDifference, daysFrom, expandEvents, formatDay, HOME_UTC_OFFSET, isTimedOnOneRow, minutesBetween,
  monthStart, moveOccurrence, occurrenceKey, placeDayEvents, planEventChange, wallTime, weekStart,
} from "@/lib/calendar";
import type { CalendarEvent, EventChange, EventOccurrence } from "@/lib/calendar";
import type { CalendarData } from "@/lib/useCalendar";
import type { TaskItem } from "@/types/types";

const VIEWS = ["month", "week", "day", "agenda"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABELS: Record<View, string> = {
  month: i18nKey("Month"), week: i18nKey("Week"), day: i18nKey("Day"), agenda: i18nKey("Agenda"),
};
const VIEW_KEY = "calendar-view";
// Messages functions/src/googleCalendar.ts stores in the status document.
const GOOGLE_ERRORS = [
  i18nKey("Google Calendar was disconnected. Connect it again to keep publishing."),
  i18nKey("Google Calendar could not be connected. Try again."),
];
const PIXELS_PER_MINUTE = 0.8;
const SNAP_MINUTES = 15;
const AGENDA_DAYS = 60;
const IMPORT_COLORS = ["blue", "emerald", "amber", "violet", "rose", "teal", "orange", "fuchsia"];
const HOME_OFFSET_MINUTES = (Date.parse("2026-01-01T00:00Z") - Date.parse(`2026-01-01T00:00${HOME_UTC_OFFSET}`)) / 60_000;
const HOURS = Array.from({ length: 23 }, (_, index) => index + 1);

interface DragData { occurrence: EventOccurrence; mode: "move" | "resize"; timed: boolean; fromDay: string }

const isOn = (occurrence: EventOccurrence, day: string): boolean =>
  occurrence.start.slice(0, 10) <= day && occurrence.lastDay >= day;

const Dot: React.FC<{ className?: string }> = ({ className }) => (
  <span aria-hidden="true" className={cn("h-2.5 w-2.5 shrink-0 rounded-full", className)} />
);

const DraggableEvent: React.FC<{
  occurrence: EventOccurrence; day: string; timed?: boolean; style?: React.CSSProperties;
  onOpen: (occurrence: EventOccurrence) => void;
}> = ({ occurrence, day, timed = false, style, onOpen }) => {
  const id = `${occurrenceKey(occurrence)}:${day}`;
  const move = useDraggable({ id, data: { occurrence, mode: "move", timed, fromDay: day } satisfies DragData });
  const resize = useDraggable({ id: `${id}:resize`, data: { occurrence, mode: "resize", timed, fromDay: day } satisfies DragData });
  return (
    <div
      className={cn(
        "flex min-w-0 overflow-hidden rounded bg-surface-2 text-xs text-foreground",
        timed ? "absolute border border-surface" : "relative h-5 shrink-0",
        (move.isDragging || resize.isDragging) && "z-30 opacity-80 shadow-elevated"
      )}
      style={{
        ...style,
        ...(move.transform ? { transform: `translate(${move.transform.x}px, ${move.transform.y}px)` } : {}),
        ...(resize.transform && style?.height ? { height: Math.max(12, Number(style.height) + resize.transform.y) } : {}),
      }}>
      <span aria-hidden="true" className={cn("w-[3px] shrink-0", eventDotClass(occurrence.event.color))} />
      <button ref={move.setNodeRef} type="button" {...move.listeners}
        className={cn("flex min-w-0 flex-1 touch-manipulation gap-1 px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          timed ? "flex-col items-start py-0.5" : "items-center")}
        onClick={(event) => { event.stopPropagation(); onOpen(occurrence); }}>
        {!occurrence.event.allDay && <span className="num shrink-0 text-muted-foreground">{occurrence.start.slice(11)}</span>}
        <span className="min-w-0 truncate font-medium">{occurrence.event.title}</span>
      </button>
      {timed && occurrence.lastDay === day && (
        <span ref={resize.setNodeRef} aria-hidden="true" {...resize.listeners} onClick={(event) => event.stopPropagation()}
          className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize touch-none" />
      )}
    </div>
  );
};

const DropDay: React.FC<React.HTMLAttributes<HTMLDivElement> & { day: string; zone: string }> = ({ day, zone, className, ...props }) => {
  const { setNodeRef, isOver } = useDroppable({ id: `${zone}:${day}`, data: { day } });
  return <div ref={setNodeRef} className={cn(className, isOver && "bg-primary-soft")} {...props} />;
};

interface CalendarProps {
  data: CalendarData;
  tasks: TaskItem[];
  todayDateKey: string;
  onOpenTasks: () => void;
}

const Calendar: React.FC<CalendarProps> = ({ data, tasks, todayDateKey, onOpenTasks }) => {
  const { t, locale } = useLanguage();
  const toast = useToast();
  const [view, setView] = useState<View>(() => {
    const stored = readPreference<View>(VIEW_KEY, "month");
    return VIEWS.includes(stored) ? stored : "month";
  });
  const [day, setDay] = useState(todayDateKey);
  const [agendaLength, setAgendaLength] = useState(AGENDA_DAYS);
  const [search, setSearch] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ initial: CalendarEvent; original: CalendarEvent | null; day: string } | null>(null);
  const [choice, setChoice] = useState<SeriesChoice | null>(null);
  const [now, setNow] = useState(() => wallTime(Date.now()));
  const fileInput = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const openingSearch = useRef(false);
  const google = useGoogleCalendarStatus();
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const runGoogle = (action: () => Promise<void>, failure: string) => {
    action().catch((error) => {
      console.error("Google Calendar request failed:", error);
      toast({ message: t(failure), tone: "negative" });
    });
  };
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short hold keeps scrolling usable on touch screens.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } })
  );

  const days = useMemo(() => {
    if (view === "day") return [day];
    if (view === "week") return daysFrom(weekStart(day), 7);
    if (view === "agenda") return daysFrom(day, agendaLength);
    const first = weekStart(monthStart(day));
    const weeks = Math.ceil((dayDifference(first, addMonths(monthStart(day), 1))) / 7);
    return daysFrom(first, weeks * 7);
  }, [view, day, agendaLength]);

  const { events, loadFrom, change } = data;
  const searchText = search?.trim().toLowerCase() ?? "";
  useEffect(() => { loadFrom(searchText ? "0000-01-01" : days[0]); }, [days, loadFrom, searchText]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(wallTime(Date.now())), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    // Open time grids at the working day instead of midnight.
    if (view === "week" || view === "day") grid.current?.scrollTo({ top: 7 * 60 * PIXELS_PER_MINUTE });
  }, [view]);

  const occurrences = useMemo(() => expandEvents(events, days[0], days[days.length - 1]), [events, days]);
  const tasksByDay = useMemo(() => {
    const result = new Map<string, TaskItem[]>();
    tasks.filter((task) => task.status === "incomplete" && task.dueDate).forEach((task) =>
      result.set(task.dueDate!, [...(result.get(task.dueDate!) ?? []), task]));
    return result;
  }, [tasks]);
  const results = useMemo(() => {
    if (!searchText) return [];
    return events.filter((event) => `${event.title} ${event.location} ${event.note}`.toLowerCase().includes(searchText))
      // A series is represented by its next occurrence, or its first when finished.
      .map((event) => expandEvents([event], todayDateKey, addDays(todayDateKey, 1500))[0]
        ?? expandEvents([event], event.start.slice(0, 10), addDays(event.start.slice(0, 10), 1500))[0])
      .filter(Boolean).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 100);
  }, [events, searchText, todayDateKey]);

  const changeView = (next: View) => { setView(next); writePreference(VIEW_KEY, next); };
  const step = (direction: number) => setDay(view === "month" ? addMonths(day, direction)
    : addDays(day, direction * (view === "week" ? 7 : view === "agenda" ? 30 : 1)));
  const create = (onDay: string, time?: string) => {
    const hour = Math.min(23, Number(now.slice(11, 13)) + 1);
    setEditor({ initial: newEvent(onDay, time ?? `${String(hour).padStart(2, "0")}:00`), original: null, day: onDay });
  };
  const open = (occurrence: EventOccurrence) => setEditor({
    initial: { ...occurrence.event, start: occurrence.start, end: occurrence.end }, original: occurrence.event, day: occurrence.day,
  });
  const apply = (next: EventChange) => {
    try { change(next); }
    catch (error) {
      toast({
        message: error instanceof Error ? calendarErrorText(error.message, t) : t("The calendar could not be saved. Reload to see what is stored."),
        tone: "negative",
      });
    }
    setEditor(null);
    setChoice(null);
  };

  const finishDrag = ({ active, over, delta }: DragEndEvent) => {
    const drag = active.data.current as DragData | undefined;
    if (!drag) return;
    const minutes = drag.timed ? Math.round(delta.y / PIXELS_PER_MINUTE / SNAP_MINUTES) * SNAP_MINUTES : 0;
    const target = over?.data.current?.day as string | undefined;
    if (drag.mode === "move" && !target) return;
    const moved = drag.mode === "move" ? dayDifference(drag.fromDay, target!) * 1440 + minutes : 0;
    const draft = drag.mode === "move" ? moveOccurrence(drag.occurrence, moved, moved) : moveOccurrence(drag.occurrence, 0, minutes);
    if (draft.start === drag.occurrence.start && draft.end === drag.occurrence.end) return;
    const { event: original, day: occurrenceDay } = drag.occurrence;
    if (original.repeat) setChoice({ original, day: occurrenceDay, draft, allowOne: true });
    else apply(planEventChange(original, occurrenceDay, draft, "all"));
  };

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!files.length) return;
    try {
      const { calendarTexts, parseIcs } = await import("@/lib/ics");
      const texts = (await Promise.all(files.map(calendarTexts))).flat();
      // Each calendar keeps its own colour, as it had in Google Calendar.
      const results = texts.map((text, index) => parseIcs(text, IMPORT_COLORS[index % IMPORT_COLORS.length]));
      const imported = results.flatMap((result) => result.events);
      const simplified = results.reduce((sum, result) => sum + result.simplified, 0);
      const skipped = results.reduce((sum, result) => sum + result.skipped, 0);
      change({ set: imported, remove: [] });
      toast({ message: [
        t("{count} events imported.", { count: imported.length }),
        simplified ? t("{count} have a repeat pattern Sophos cannot copy and were added once.", { count: simplified }) : "",
        skipped ? t("{count} could not be read.", { count: skipped }) : "",
      ].filter(Boolean).join(" "), duration: 6000 });
    } catch (error) {
      console.error("Could not import calendar:", error);
      toast({
        message: error instanceof Error && error.message.startsWith("This is not") ? calendarErrorText(error.message, t)
          : t("The file could not be imported. Export it again and retry."),
        tone: "negative",
      });
    }
  };

  const longDay = (onDay: string) => formatDay(onDay, locale, { weekday: "long", day: "numeric", month: "long" });
  const heading = view === "day" ? formatDay(day, locale, { weekday: "short", day: "numeric", month: "long", year: "numeric" })
    : formatDay(view === "week" ? days[3] : day, locale, { month: "long", year: "numeric" });

  const eventRow = (occurrence: EventOccurrence, trailing: string) => (
    <ListRow key={occurrenceKey(occurrence)} role="listitem" onSelect={() => open(occurrence)}
      leading={<Dot className={eventDotClass(occurrence.event.color)} />}
      title={occurrence.event.title}
      meta={occurrence.event.location || undefined}
      trailing={<span className="num shrink-0 text-sm text-muted-foreground">{trailing}</span>} />
  );

  const dayList = (onDay: string) => {
    const items = occurrences.filter((occurrence) => isOn(occurrence, onDay));
    const due = tasksByDay.get(onDay) ?? [];
    if (!items.length && !due.length) return null;
    return (
      <List>
        {items.map((occurrence) => eventRow(occurrence, timeLabel(occurrence, onDay, t)))}
        {due.map((task) => (
          <ListRow key={task.id ?? task.title} role="listitem" onSelect={onOpenTasks}
            leading={<Dot className="border-[1.5px] border-muted-foreground" />}
            title={task.title}
            trailing={<span className="num shrink-0 text-sm text-muted-foreground">{task.dueTime ?? t("Task")}</span>} />
        ))}
      </List>
    );
  };

  const nothingPlanned = (
    <div className="rounded-lg border bg-surface">
      <EmptyState title={t("Nothing planned.")} />
    </div>
  );

  const taskChips = (onDay: string, limit = Infinity) => (tasksByDay.get(onDay) ?? []).slice(0, limit).map((task) => (
    <button key={task.id ?? task.title} type="button" onClick={(event) => { event.stopPropagation(); onOpenTasks(); }}
      className="flex h-5 min-w-0 shrink-0 items-center gap-1 rounded border border-dashed border-muted-foreground/50 px-1 text-left text-xs text-muted-foreground">
      {task.dueTime && <span className="num shrink-0">{task.dueTime}</span>}
      <span className="min-w-0 truncate">{task.title}</span>
    </button>
  ));

  const monthView = (
    <>
      <div className="grid grid-cols-7 overflow-hidden rounded-lg border bg-surface" role="group" aria-label={t("Month")}>
        {days.slice(0, 7).map((weekday) => (
          <span key={weekday} className="py-1.5 text-center text-xs text-subtle">{formatDay(weekday, locale, { weekday: "short" })}</span>
        ))}
        {days.map((onDay, index) => {
          const items = occurrences.filter((occurrence) => isOn(occurrence, onDay));
          const dueCount = tasksByDay.get(onDay)?.length ?? 0;
          const shown = items.slice(0, 3);
          const hidden = items.length + dueCount - shown.length - Math.min(dueCount, 3 - shown.length);
          const selected = onDay === day;
          return (
            <DropDay key={onDay} day={onDay} zone="month" onClick={() => setDay(onDay)}
              className={cn("flex min-h-[5.5rem] min-w-0 cursor-pointer flex-col gap-0.5 border-t p-0.5 transition-colors sm:min-h-24 sm:p-1",
                index % 7 && "border-l", selected && "bg-surface-2")}>
              <button type="button" aria-pressed={selected} aria-label={longDay(onDay)}
                className={cn("num mx-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected ? "bg-primary font-semibold text-primary-foreground"
                    : onDay === todayDateKey ? "font-semibold text-primary"
                      : onDay.slice(0, 7) !== day.slice(0, 7) ? "text-subtle" : "text-foreground")}>
                {Number(onDay.slice(8))}
              </button>
              {shown.map((occurrence) => <DraggableEvent key={occurrenceKey(occurrence)} occurrence={occurrence} day={onDay} onOpen={open} />)}
              {taskChips(onDay, 3 - shown.length)}
              {hidden > 0 && <span className="num px-1 text-xs text-muted-foreground">+{hidden}</span>}
            </DropDay>
          );
        })}
      </div>
      <PageSection aria-labelledby="calendar-selected-title">
        <SectionHeader id="calendar-selected-title" title={longDay(day)} />
        {dayList(day) ?? nothingPlanned}
      </PageSection>
    </>
  );

  const columns = { gridTemplateColumns: `2.75rem repeat(${days.length}, minmax(0, 1fr))` };
  const timeGrid = (
    <div ref={grid} className="max-h-[70dvh] overflow-y-auto overscroll-contain rounded-lg border bg-surface">
      <div className="sticky top-0 z-20 grid border-b bg-surface" style={columns}>
        <span />
        {days.map((onDay) => (
          <DropDay key={onDay} day={onDay} zone="all-day" className="flex min-w-0 flex-col gap-0.5 border-l p-0.5 pb-1">
            <button type="button" aria-label={longDay(onDay)} onClick={() => { setDay(onDay); changeView("day"); }}
              className="flex min-h-11 flex-col items-center justify-center rounded-md hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="text-xs text-subtle">{formatDay(onDay, locale, { weekday: "short" })}</span>
              <span className={cn("num flex h-6 w-6 items-center justify-center rounded-full text-sm font-medium",
                onDay === todayDateKey && "bg-primary text-primary-foreground")}>{Number(onDay.slice(8))}</span>
            </button>
            {occurrences.filter((occurrence) => !isTimedOnOneRow(occurrence) && isOn(occurrence, onDay))
              .map((occurrence) => <DraggableEvent key={occurrenceKey(occurrence)} occurrence={occurrence} day={onDay} onOpen={open} />)}
            {taskChips(onDay)}
          </DropDay>
        ))}
      </div>
      <div className="relative grid" style={{ ...columns, height: 1440 * PIXELS_PER_MINUTE }}>
        {HOURS.map((hour) => (
          <div key={hour} aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t border-border/60"
            style={{ top: hour * 60 * PIXELS_PER_MINUTE }}>
            <span className="num absolute left-0 w-10 -translate-y-1/2 bg-surface pr-1 text-right text-xs text-subtle">
              {String(hour).padStart(2, "0")}:00
            </span>
          </div>
        ))}
        <span />
        {days.map((onDay) => (
          <DropDay key={onDay} day={onDay} zone="hours" className="relative border-l"
            onClick={(event) => {
              const minutes = (event.clientY - event.currentTarget.getBoundingClientRect().top) / PIXELS_PER_MINUTE;
              const slot = Math.min(1410, Math.max(0, Math.floor(minutes / 30) * 30));
              create(onDay, `${String(Math.floor(slot / 60)).padStart(2, "0")}:${String(slot % 60).padStart(2, "0")}`);
            }}>
            {placeDayEvents(occurrences, onDay).map(({ occurrence, top, height, lane, lanes }) => (
              <DraggableEvent key={occurrenceKey(occurrence)} occurrence={occurrence} day={onDay} timed onOpen={open}
                style={{ top: top * PIXELS_PER_MINUTE, height: height * PIXELS_PER_MINUTE, left: `${lane / lanes * 100}%`, width: `${100 / lanes}%` }} />
            ))}
            {now.slice(0, 10) === onDay && (
              <span aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-primary before:absolute before:-left-1 before:-top-[3px] before:h-2 before:w-2 before:rounded-full before:bg-primary before:content-['']"
                style={{ top: minutesBetween(`${onDay}T00:00`, now) * PIXELS_PER_MINUTE }} />
            )}
          </DropDay>
        ))}
      </div>
    </div>
  );

  const agendaDays = view === "agenda" ? days.map((onDay) => ({ onDay, list: dayList(onDay) })).filter((item) => item.list) : [];
  const agenda = (
    <div className="flex flex-col gap-3">
      {agendaDays.map(({ onDay, list }) => (
        <section key={onDay} aria-label={longDay(onDay)}>
          <h3 className={cn("flex h-9 items-center px-1 text-sm font-medium", onDay === todayDateKey ? "text-primary" : "text-foreground")}>
            {formatDay(onDay, locale, { weekday: "short", day: "numeric", month: "short" })}
          </h3>
          {list}
        </section>
      ))}
      {!agendaDays.length && nothingPlanned}
      <Button variant="outline" onClick={() => setAgendaLength((length) => length + AGENDA_DAYS)}>{t("Show later dates")}</Button>
    </div>
  );

  const searchResults = (
    <div aria-live="polite">
      {results.length ? (
        <List>
          {results.map((occurrence) => eventRow(occurrence, formatDay(occurrence.day, locale, { day: "numeric", month: "short", year: "numeric" })))}
        </List>
      ) : (
        <div className="rounded-lg border bg-surface">
          <EmptyState title={data.loading ? t("Loading events…") : t("No matching events.")} />
        </div>
      )}
    </div>
  );

  return (
    <PageStack>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1">
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold" aria-live="polite">{heading}</h2>
          {day !== todayDateKey && <Button variant="ghost" className="px-3" onClick={() => setDay(todayDateKey)}>{t("Today")}</Button>}
          <Button variant="ghost" size="icon" aria-label={t("Previous period")} onClick={() => step(-1)}><ChevronLeft /></Button>
          <Button variant="ghost" size="icon" aria-label={t("Next period")} onClick={() => step(1)}><ChevronRight /></Button>
        </div>
        <div className="flex items-center gap-1">
          <ToggleGroup type="single" value={view} onValueChange={(value) => { if (value) changeView(value as View); }}
            className="min-w-0 flex-1 sm:max-w-sm" aria-label={t("Calendar view")}>
            {VIEWS.map((item) => <ToggleGroupItem key={item} value={item} className="px-1.5">{t(VIEW_LABELS[item])}</ToggleGroupItem>)}
          </ToggleGroup>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="ml-auto text-muted-foreground" aria-label={t("Calendar options")}><MoreHorizontal /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
              // Keep focus in the search field that just opened.
              if (openingSearch.current) { event.preventDefault(); openingSearch.current = false; }
            }}>
              <DropdownMenuItem onSelect={() => { openingSearch.current = true; setSearch(""); }}><Search />{t("Search events")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => fileInput.current?.click()}><Upload />{t("Import calendar (.ics or .zip)")}</DropdownMenuItem>
              {google && (
                <DropdownMenuItem onSelect={() => google.connected ? setConfirmingDisconnect(true)
                  : runGoogle(connectGoogleCalendar, i18nKey("Google Calendar could not be connected. Try again."))}>
                  <CalendarSync />{google.connected ? t("Stop publishing to Google Calendar") : t("Publish to Google Calendar")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="icon" className="sm:w-auto sm:px-4" onClick={() => create(day)}>
            <Plus /><span className="max-sm:sr-only">{t("New event")}</span>
          </Button>
        </div>
      </div>
      <input ref={fileInput} type="file" accept=".ics,.zip,text/calendar,application/zip" multiple className="sr-only" tabIndex={-1} aria-label={t("Calendar file")}
        onChange={(event) => void importFile(event)} />
      {search !== null && (
        <div className="flex items-center gap-1">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-subtle" aria-hidden="true" />
            <Input type="search" autoFocus value={search} aria-label={t("Search events")} placeholder={t("Search title, place, or note")}
              className="pl-10" enterKeyHint="search" autoComplete="off" onChange={(event) => setSearch(event.target.value)} />
          </div>
          <Button variant="ghost" size="icon" aria-label={t("Close search")} onClick={() => setSearch(null)}><X /></Button>
        </div>
      )}
      {data.error && <Banner tone="negative">{calendarErrorText(data.error, t)}</Banner>}
      {google?.error && <Banner tone="negative">{t(GOOGLE_ERRORS.includes(google.error) ? google.error : GOOGLE_ERRORS[0])}</Banner>}
      {-new Date().getTimezoneOffset() !== HOME_OFFSET_MINUTES && (
        <p className="text-sm text-subtle">{t("Times are shown in Kuala Lumpur time.")}</p>
      )}
      <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragEnd={finishDrag}>
        {searchText ? searchResults : view === "month" ? monthView : view === "agenda" ? agenda : timeGrid}
      </DndContext>
      {editor && <EventEditor key={`${editor.initial.id}:${editor.initial.start}`} {...editor} onApply={apply} onChooseScope={setChoice} onClose={() => setEditor(null)} />}
      <SeriesScopeDialog choice={choice} onChoose={apply} onCancel={() => setChoice(null)} />
      <AlertDialog open={confirmingDisconnect} onOpenChange={setConfirmingDisconnect}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Stop publishing to Google Calendar?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("The Sophos calendar is removed from your Google account. Your events stay in Sophos.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction destructive onClick={() => runGoogle(disconnectGoogleCalendar, i18nKey("Google Calendar could not be disconnected. Try again."))}>
              {t("Stop publishing")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageStack>
  );
};

export default Calendar;
