import React, { FormEvent, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ColorSwatches } from "@/components/tasks/GroupBits";
import { getGroupColor } from "@/components/tasks/taskUi";
import { i18nKey, Translate, useLanguage, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  addDays, addMinutes, dayDifference, formatDay, minutesBetween, occurrenceDays, occurrenceTimeLabel, planEventChange,
  validateEvent, weekdayOf,
} from "@/lib/calendar";
import type { CalendarEvent, EventChange, EventOccurrence, EventRepeat, SeriesScope } from "@/lib/calendar";
import type { TaskGroupColorToken } from "@/types/types";

const REPEAT_OPTIONS = [
  ["none", i18nKey("Does not repeat")],
  ["daily", i18nKey("Daily")],
  ["weekly", i18nKey("Weekly")],
  ["monthly", i18nKey("Monthly on this date")],
  ["monthly-nth", i18nKey("Monthly on this weekday")],
  ["yearly", i18nKey("Yearly on this date")],
  ["yearly-nth", i18nKey("Yearly on this weekday")],
] as const;

const TIMED_REMINDERS: Array<[number, string]> = [
  [0, i18nKey("At the start")], [5, ""], [10, ""], [30, ""],
  [60, i18nKey("1 hour before")], [1440, i18nKey("1 day before")], [10080, i18nKey("1 week before")],
];
const ALL_DAY_REMINDERS: Array<[number, string]> = [
  [0, i18nKey("On the day at 09:00")], [1440, i18nKey("1 day before at 09:00")], [10080, i18nKey("1 week before at 09:00")],
];
const REPEAT_UNITS = { daily: i18nKey("days"), weekly: i18nKey("weeks"), monthly: i18nKey("months"), yearly: i18nKey("years") };
// 2026-06-01 is a Monday; used only to name weekdays.
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0].map((weekday, index) => ({ weekday, sample: addDays("2026-06-01", index) }));

// English messages thrown by the calendar data layer, shown translated.
const KNOWN_ERRORS = new Set([
  i18nKey("Add a title."),
  i18nKey("Choose a valid start and end."),
  i18nKey("The end must be after the start."),
  i18nKey("The repeat end date must be after the start."),
  i18nKey("Sign in to save events."),
  i18nKey("The calendar could not be saved. Reload to see what is stored."),
  i18nKey("The calendar could not be loaded. Reload to try again."),
  i18nKey("This is not a calendar file. Choose an .ics file."),
]);
export const calendarErrorText = (message: string, t: Translate): string =>
  KNOWN_ERRORS.has(message) ? t(message) : message;

/** The hours an occurrence covers on one day, translated. */
// shortcut: re-reads occurrenceTimeLabel's English output; make it return parts if its wording changes.
export const timeLabel = (occurrence: EventOccurrence, day: string, t: Translate): string => {
  const label = occurrenceTimeLabel(occurrence, day);
  if (label === "All day") return t("All day");
  return label.startsWith("Until ") ? t("Until {time}", { time: label.slice(6) }) : label;
};

export const eventDotClass = (color: string): string => getGroupColor(color as TaskGroupColorToken).dot;

export const newEvent = (day: string, time: string | null): CalendarEvent => ({
  id: crypto.randomUUID(), title: "", note: "", location: "",
  start: time ? `${day}T${time}` : day, end: time ? addMinutes(`${day}T${time}`, 60) : day,
  allDay: !time, color: "blue", repeat: null, exceptions: [], reminderMinutes: time ? 30 : null,
});

const nthOf = (day: string): number => {
  const nth = Math.ceil(Number(day.slice(8, 10)) / 7);
  return nth > 4 ? -1 : nth;
};

/** Aligns derived repeat fields, and the start, with the chosen date. */
function settleRepeat(event: CalendarEvent): CalendarEvent {
  if (!event.repeat) return event;
  const day = event.start.slice(0, 10);
  const settled = { ...event, repeat: { ...event.repeat, nth: event.repeat.nth ? nthOf(day) : null } };
  const first = occurrenceDays({ ...settled, exceptions: [] }, day).next().value;
  const minutes = first ? dayDifference(day, first) * 1440 : 0;
  if (!minutes) return settled;
  const move = (wall: string) => event.allDay ? addDays(wall, minutes / 1440) : addMinutes(wall, minutes);
  return { ...settled, start: move(event.start), end: move(event.end) };
}

export interface SeriesChoice {
  original: CalendarEvent;
  day: string;
  draft: CalendarEvent | null;
  /** A new repeat rule cannot apply to a single occurrence. */
  allowOne: boolean;
}

const SCOPES: Array<[SeriesScope, string]> = [
  ["one", i18nKey("This event")], ["following", i18nKey("This and following events")], ["all", i18nKey("All events")],
];

/** Asks how much of a repeating series an edit or deletion applies to. */
export const SeriesScopeDialog: React.FC<{
  choice: SeriesChoice | null;
  onChoose: (change: EventChange) => void;
  onCancel: () => void;
}> = ({ choice, onChoose, onCancel }) => {
  const t = useT();
  return (
    <Dialog open={choice !== null} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{choice?.draft ? t("Change repeating event") : t("Delete repeating event")}</DialogTitle>
          <DialogDescription>{t("Choose which events this applies to.")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="gap-2 pb-4 sm:pb-5">
          {SCOPES.filter(([scope]) => scope !== "one" || choice?.allowOne).map(([scope, label]) => (
            <Button key={scope} variant="outline" onClick={() => {
              if (choice) onChoose(planEventChange(choice.original, choice.day, choice.draft, scope));
            }}>{t(label)}</Button>
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
};

interface EventEditorProps {
  /** The event as shown; `day` is set when it already exists. */
  initial: CalendarEvent;
  original: CalendarEvent | null;
  day: string;
  onApply: (change: EventChange) => void;
  onChooseScope: (choice: SeriesChoice) => void;
  onClose: () => void;
}

const EventEditor: React.FC<EventEditorProps> = ({ initial, original, day, onApply, onChooseScope, onClose }) => {
  const { t, locale } = useLanguage();
  const [draft, setDraft] = useState<CalendarEvent>(initial);
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<CalendarEvent>) => setDraft((current) => ({ ...current, ...patch }));
  const startDay = draft.start.slice(0, 10);
  const endDay = draft.end.slice(0, 10);
  const repeat = draft.repeat;
  const repeatValue = repeat ? `${repeat.frequency}${repeat.nth ? "-nth" : ""}` : "none";

  // Moving the start keeps the event's length.
  const setStart = (start: string) => setDraft((current) => {
    if (start.length !== (current.allDay ? 10 : 16)) return current;
    const end = current.allDay
      ? addDays(start, Math.max(0, dayDifference(current.start, current.end)))
      : addMinutes(start, Math.max(0, minutesBetween(current.start, current.end)));
    const weekdays = current.repeat?.weekdays.length === 1 ? [weekdayOf(start)] : current.repeat?.weekdays ?? [];
    return { ...current, start, end, repeat: current.repeat && { ...current.repeat, weekdays } };
  });

  const setAllDay = (allDay: boolean) => update(allDay
    ? { allDay, start: startDay, end: endDay, reminderMinutes: null }
    : { allDay, start: `${startDay}T09:00`, end: `${endDay}T10:00`, reminderMinutes: 30 });

  const setRepeat = (value: string) => {
    if (value === "none") { update({ repeat: null }); return; }
    const [frequency, nth] = value.split("-");
    update({ repeat: {
      frequency: frequency as EventRepeat["frequency"], interval: 1, until: repeat?.until ?? null,
      weekdays: frequency === "weekly" ? [weekdayOf(startDay)] : [], nth: nth ? nthOf(startDay) : null,
    } });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = settleRepeat({ ...draft, title: draft.title.trim(), note: draft.note.trim(), location: draft.location.trim() });
    const problem = validateEvent(next);
    if (problem) { setError(calendarErrorText(problem, t)); return; }
    if (original?.repeat) {
      onChooseScope({ original, day, draft: next, allowOne: JSON.stringify(next.repeat) === JSON.stringify(initial.repeat) });
    } else if (original) onApply(planEventChange(original, day, next, "all"));
    else onApply({ set: [next], remove: [] });
  };

  const remove = () => {
    if (!original) return;
    if (original.repeat) onChooseScope({ original, day, draft: null, allowOne: true });
    else onApply(planEventChange(original, day, null, "all"));
  };

  const reminders = draft.allDay ? ALL_DAY_REMINDERS : TIMED_REMINDERS;
  const reminderLabel = (minutes: number, label: string) => label ? t(label) : t("{count} minutes before", { count: minutes });
  const customReminder = draft.reminderMinutes !== null && !reminders.some(([minutes]) => minutes === draft.reminderMinutes);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby="event-editor-description">
        <form onSubmit={submit} noValidate className="flex flex-col">
          <DialogHeader>
            <DialogTitle>{original ? t("Edit event") : t("New event")}</DialogTitle>
            <DialogDescription id="event-editor-description" className="sr-only">
              {t("Set the time, repeat, and reminder for this event.")}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field label={t("Title")} htmlFor="event-title">
              <Input id="event-title" value={draft.title} maxLength={500} autoFocus={!original} enterKeyHint="done"
                aria-invalid={Boolean(error)} placeholder={t("Dinner, dentist, flight")}
                onChange={(event) => { update({ title: event.target.value }); setError(null); }} />
            </Field>
            <label className="flex min-h-11 items-center gap-3 text-base">
              <Checkbox checked={draft.allDay} onCheckedChange={(checked) => setAllDay(checked === true)} />
              {t("All day")}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("Start date")} htmlFor="event-start-date">
                <DatePicker id="event-start-date" compact value={startDay}
                  onChange={(value) => setStart(`${value}${draft.start.slice(10)}`)} />
              </Field>
              {!draft.allDay ? (
                <Field label={t("Start time")} htmlFor="event-start-time">
                  <Input id="event-start-time" type="time" required value={draft.start.slice(11)}
                    onChange={(event) => setStart(`${startDay}T${event.target.value}`)} />
                </Field>
              ) : (
                <Field label={t("End date")} htmlFor="event-end-date">
                  <DatePicker id="event-end-date" compact min={startDay} value={endDay}
                    onChange={(value) => value && update({ end: value })} />
                </Field>
              )}
              {!draft.allDay && <>
                <Field label={t("End date")} htmlFor="event-end-date">
                  <DatePicker id="event-end-date" compact min={startDay} value={endDay}
                    onChange={(value) => value && update({ end: `${value}${draft.end.slice(10)}` })} />
                </Field>
                <Field label={t("End time")} htmlFor="event-end-time">
                  <Input id="event-end-time" type="time" required value={draft.end.slice(11)}
                    onChange={(event) => event.target.value && update({ end: `${endDay}T${event.target.value}` })} />
                </Field>
              </>}
            </div>
            <Field label={t("Repeat")} htmlFor="event-repeat">
              <Select value={repeatValue} onValueChange={setRepeat}>
                <SelectTrigger id="event-repeat"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REPEAT_OPTIONS.map(([value, label]) => <SelectItem key={value} value={value}>{t(label)}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            {repeat && <>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Repeat every")} htmlFor="event-interval">
                  <div className="flex items-center gap-2">
                    <Input id="event-interval" type="number" inputMode="numeric" min={1} max={99} value={repeat.interval}
                      className="num w-16"
                      onChange={(event) => update({ repeat: { ...repeat, interval: Math.min(99, Math.max(1, Math.floor(Number(event.target.value)) || 1)) } })} />
                    <span className="text-sm text-muted-foreground">{t(REPEAT_UNITS[repeat.frequency])}</span>
                  </div>
                </Field>
                <Field label={t("Repeat until (optional)")} htmlFor="event-until">
                  <DatePicker id="event-until" compact clearable min={startDay} value={repeat.until ?? ""}
                    placeholder={t("No end")} onChange={(value) => update({ repeat: { ...repeat, until: value || null } })} />
                </Field>
              </div>
              {repeat.frequency === "weekly" && (
                <div role="group" aria-label={t("Repeat on")} className="grid grid-cols-7 gap-1">
                  {WEEKDAYS.map(({ weekday, sample }) => {
                    const selected = repeat.weekdays.includes(weekday);
                    return (
                      <button key={weekday} type="button" aria-pressed={selected}
                        aria-label={formatDay(sample, locale, { weekday: "long" })}
                        onClick={() => {
                          const weekdays = selected ? repeat.weekdays.filter((item) => item !== weekday) : [...repeat.weekdays, weekday];
                          if (weekdays.length) update({ repeat: { ...repeat, weekdays } });
                        }}
                        className={cn(
                          "flex h-11 items-center justify-center rounded-md border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          selected ? "border-primary bg-primary text-primary-foreground" : "bg-surface text-foreground hover:bg-surface-2"
                        )}>
                        {formatDay(sample, locale, { weekday: "narrow" })}
                      </button>
                    );
                  })}
                </div>
              )}
            </>}
            <Field label={t("Reminder")} htmlFor="event-reminder">
              <Select value={String(draft.reminderMinutes ?? "none")}
                onValueChange={(value) => update({ reminderMinutes: value === "none" ? null : Number(value) })}>
                <SelectTrigger id="event-reminder"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("No reminder")}</SelectItem>
                  {reminders.map(([minutes, label]) => (
                    <SelectItem key={minutes} value={String(minutes)}>{reminderLabel(minutes, label)}</SelectItem>
                  ))}
                  {customReminder && (
                    <SelectItem value={String(draft.reminderMinutes)}>{reminderLabel(draft.reminderMinutes!, "")}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t("Location (optional)")} htmlFor="event-location">
              <Input id="event-location" value={draft.location} maxLength={1000} onChange={(event) => update({ location: event.target.value })} />
            </Field>
            <Field label={t("Note (optional)")} htmlFor="event-note">
              <Textarea id="event-note" value={draft.note} maxLength={8000} onChange={(event) => update({ note: event.target.value })} />
            </Field>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-muted-foreground">{t("Colour")}</span>
              <ColorSwatches value={draft.color as TaskGroupColorToken} label={t("Colour")} onChange={(color) => update({ color })} />
            </div>
            {error && <p role="alert" className="text-sm text-negative">{error}</p>}
          </DialogBody>
          <DialogFooter>
            {original && (
              <Button variant="ghost" className="text-negative hover:text-negative" onClick={remove}>
                <Trash2 />
                {t("Delete")}
              </Button>
            )}
            <Button type="submit" className="w-full sm:w-auto">{t("Save event")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default EventEditor;
