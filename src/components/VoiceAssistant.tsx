import React, { FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, CalendarDays, CheckCircle2, ChevronDown, CircleCheck, Keyboard, ListTodo, Loader2, Mic, Plus, Square, Trash2, Wallet, X } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { AmountInput, parseAmount } from "@/components/ui/amount-input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { auth } from "../firebaseConfig";
import { TRANSACTION_CATEGORIES } from "../../functions/src/shared/assistant";
import {
  answerQuestion, applyAction, askAssistant, warmAssistant, assistantErrorMessage, editAction, findMatches, loadBudgets, loadEvents, loadLedger, matchEntity, prepareAction, questionPeriod,
} from "@/lib/assistant";
import type { AssistantAction, AssistantAnswer, AssistantContext, AssistantMatch, AssistantQuestion } from "@/lib/assistant";
import { addMonths, applyEventChange, formatDay } from "@/lib/calendar";
import type { EventChange, SeriesScope } from "@/lib/calendar";
import { CategoryIcon } from "@/lib/categories";
import { formatMoney } from "@/lib/format";
import { i18nKey, useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Transaction } from "@/types/types";

const MAX_SECONDS = 60;
const MATCH_MONTHS = 3;
// Chrome on Android records WebM/Opus; Safari records MP4.
const RECORDING_TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
const EXAMPLES = [i18nKey("Lunch 12.50"), i18nKey("Remind me to pay rent on Friday at 6pm"), i18nKey("How much did I spend on food last month?")];
const CLOSE_AFTER_SAVE_MS = 1200;
const SETTLE_MS = 50;

const KIND_LABELS: Record<AssistantAction["kind"], string> = {
  transaction_add: i18nKey("Add transaction"), transaction_update: i18nKey("Change transaction"), task_add: i18nKey("Add task"), task_update: i18nKey("Change task"),
  task_complete: i18nKey("Complete task"), event_add: i18nKey("Add event"), event_update: i18nKey("Change event"), delete: i18nKey("Delete"),
  question: i18nKey("Question"),
};
const ENTITY_LABELS = { transaction: i18nKey("Delete transaction"), task: i18nKey("Delete task"), event: i18nKey("Delete event") };
const REPEAT_LABELS = { daily: i18nKey("Repeats daily"), weekly: i18nKey("Repeats weekly"), monthly: i18nKey("Repeats monthly"), yearly: i18nKey("Repeats yearly") };
const SUBJECT_LABELS: Record<AssistantQuestion["subject"], string> = {
  transactions: i18nKey("Transactions"), budget: i18nKey("Budget left this month"), tasks: i18nKey("Tasks"), events: i18nKey("Calendar"),
  forecast: i18nKey("Spending forecast"),
};

const SCOPE_LABELS: Record<SeriesScope, string> = { one: i18nKey("This event"), following: i18nKey("This and following events"), all: i18nKey("All events") };

// Text the data layer returns in English (errors and answer headlines), translated with t(text).
void [
  i18nKey("You are offline. Try again when connected."),
  i18nKey("The free AI limit has been reached. Try again in a minute, or tomorrow if it continues."),
  i18nKey("The assistant is only available to this app's owner."),
  i18nKey("Sign in to use the assistant."),
  i18nKey("The recording was too long or could not be read. Try a shorter one."),
  i18nKey("The assistant could not be reached. Try again."),
  i18nKey("Choose which one you mean."),
  i18nKey("This event has changed. Say it again."),
  i18nKey("Not available in the preview."),
  i18nKey("No budget is set for this."),
  i18nKey("Nothing matches."),
  i18nKey("Only this month and next month can be forecast."),
  i18nKey("Not enough spending history to forecast yet."),
  i18nKey("Spent so far"),
  i18nKey("Everyday spending"),
  i18nKey("Your usual spending on each weekday"),
  i18nKey("Recurring"),
  i18nKey("Paid in this month last year"),
  i18nKey("Forecast is over budget"),
  i18nKey("Forecast is within budget"),
  i18nKey("Same month last year"),
];

type Field = "title" | "amount" | "category" | "date" | "time" | "endTime";
const FIELD_LABELS: Record<Field, string> = {
  title: i18nKey("Title"), amount: i18nKey("Amount"), category: i18nKey("Category"), date: i18nKey("Date"), time: i18nKey("Time"), endTime: i18nKey("End time"),
};
const ADD_FIELDS: Partial<Record<AssistantAction["kind"], Field[]>> = {
  transaction_add: ["title", "amount", "category", "date"],
  task_add: ["title", "date", "time"],
  event_add: ["title", "date", "time", "endTime"],
};
const UPDATE_FIELDS: Field[] = ["title", "amount", "category", "date", "time", "endTime"];
const REQUIRED: Partial<Record<AssistantAction["kind"], Field[]>> = {
  transaction_add: ["title", "amount", "date"], task_add: ["title"], event_add: ["title", "date"],
};

interface Proposal { id: string; action: AssistantAction; fields: Field[]; matches: AssistantMatch[]; matchId: string; scope: SeriesScope; error: string | null; open: boolean }
const isIncomplete = ({ action, matchId }: Proposal) => Boolean(action.target && !matchId) || (REQUIRED[action.kind] ?? []).some((field) => !action[field]);

interface Answer { id: string; question: AssistantQuestion; result: AssistantAnswer }

const toBase64 = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Keeps the typed text, so "12." survives until the next digit. */
const AmountField: React.FC<{ id: string; value: number | null; onChange: (value: number | null) => void }> = ({ id, value, onChange }) => {
  const [text, setText] = useState(value ? String(value) : "");
  return <AmountInput id={id} value={text} onValueChange={(next) => { setText(next); onChange(parseAmount(next) > 0 ? parseAmount(next) : null); }} />;
};

interface VoiceAssistantProps { context: AssistantContext; open: boolean; onOpenChange: (open: boolean) => void; onManualEntry: () => void }

/** The app's one central command: speak or type a request, check the proposals, save. */
const VoiceAssistant: React.FC<VoiceAssistantProps> = ({ context, open, onOpenChange, onManualEntry }) => {
  const { language, t } = useLanguage();
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [phase, setPhase] = useState<"idle" | "recording" | "thinking" | "saving">("idle");
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [status, setStatus] = useState<{ text: string; failed?: boolean; done?: boolean } | null>(null);
  const [unsupported, setUnsupported] = useState<string[]>([]);
  const recorder = useRef<MediaRecorder | null>(null);
  // The listening ring follows the voice level without re-rendering each frame.
  const levelRing = useRef<HTMLSpanElement>(null);
  const meter = useRef<{ context: AudioContext; frame: number } | null>(null);
  // Replies to a request that was closed or replaced are dropped.
  const request = useRef(0);
  // Records can load or change while the user speaks or a batch is saving.
  const latest = useRef(context);
  useLayoutEffect(() => { latest.current = context; });

  const stopMeter = () => {
    if (!meter.current) return;
    cancelAnimationFrame(meter.current.frame);
    void meter.current.context.close();
    meter.current = null;
  };
  const startMeter = (stream: MediaStream) => {
    if (typeof AudioContext === "undefined") return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const current = { context, frame: 0 };
    const tick = () => {
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample - 128));
      levelRing.current?.style.setProperty("--level", String(Math.min(1, peak / 48)));
      current.frame = requestAnimationFrame(tick);
    };
    current.frame = requestAnimationFrame(tick);
    meter.current = current;
  };

  const releaseMicrophone = () => {
    stopMeter();
    const current = recorder.current;
    recorder.current = null;
    if (!current) return;
    current.ondataavailable = null;
    current.onstop = null;
    if (current.state !== "inactive") current.stop();
    current.stream.getTracks().forEach((track) => track.stop());
  };
  useEffect(() => {
    if (phase !== "recording") return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);
  useEffect(() => { if (seconds >= MAX_SECONDS) recorder.current?.stop(); }, [seconds]);

  const close = () => {
    request.current += 1;
    releaseMicrophone();
    onOpenChange(false);
  };

  const ask = async (input: Parameters<typeof askAssistant>[0]) => {
    const id = ++request.current;
    setPhase("thinking"); setStatus(null); setUnsupported([]); setProposals([]); setAnswers([]); setTranscript("");
    try {
      const reply = await askAssistant(input);
      const userId = auth.currentUser?.uid;
      const context = latest.current;
      const { todayDateKey } = context;
      const changes = reply.actions.filter((action) => action.kind !== "question");
      const questions = reply.actions.flatMap((action) => action.question ? [action.question] : []);

      const needsLedger = changes.some((action) => action.target && matchEntity(action) === "transaction");
      const ledger = !needsLedger ? [] : context.isPreview || !userId ? context.transactions
        : await loadLedger(userId, addMonths(todayDateKey, -MATCH_MONTHS), null);
      const nextProposals = changes.map((original): Proposal => {
        const action = prepareAction(original);
        const matches = action.target ? findMatches(action, { tasks: context.tasks, todayDateKey, events: context.calendar.events, ledger }) : [];
        const fields = ADD_FIELDS[action.kind] ?? (action.kind.endsWith("_update") ? UPDATE_FIELDS.filter((field) => action[field] !== null) : []);
        const proposal: Proposal = { id: crypto.randomUUID(), action, fields, matches, matchId: matches[0]?.id ?? "", scope: "one", error: null, open: false };
        // A complete proposal stays one line; only a gap needs attention.
        return { ...proposal, open: isIncomplete(proposal) };
      });
      const nextAnswers = await Promise.all(questions.map(async (question): Promise<Answer> => {
        const period = questionPeriod(question, todayDateKey);
        const month = todayDateKey.slice(0, 8);
        const live = !context.isPreview && userId;
        return {
          id: crypto.randomUUID(), question,
          result: answerQuestion(question, {
            todayDateKey, tasks: context.tasks,
            budgets: !live ? context.budgets : question.subject === "budget" ? await loadBudgets(userId, todayDateKey)
              // The forecast month's budget, or the month before it when none is set.
              : question.subject === "forecast" ? await loadBudgets(userId, period.from!) : context.budgets,
            forecast: context.forecast,
            ledger: !live ? context.transactions : question.subject === "transactions" ? await loadLedger(userId, period.from, period.to)
              : question.subject === "budget" ? await loadLedger(userId, `${month}01`, `${month}31`) : [],
            events: live && question.subject === "events" ? await loadEvents(userId, period.from!) : context.calendar.events,
          }),
        };
      }));
      if (id !== request.current) return;
      setTranscript(reply.transcript);
      setProposals(nextProposals);
      setAnswers(nextAnswers);
      setText("");
      setTyping(false);
      // A server deployed before refusals existed sends none.
      const refused = reply.unsupported ?? [];
      setUnsupported(refused);
      if (!refused.length && !nextProposals.length && !nextAnswers.length) {
        setStatus({ text: t("I could not find anything to do in that. Try saying it another way.") });
      }
    } catch (error) {
      if (id !== request.current) return;
      console.error("Assistant request failed:", error);
      setStatus({ text: t(assistantErrorMessage(error)), failed: true });
    }
    setPhase("idle");
  };

  const startRecording = async () => {
    setStatus(null);
    const mimeType = typeof MediaRecorder === "undefined" ? undefined : RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType || !navigator.mediaDevices) {
      setStatus({ text: t("This browser cannot record audio. Type your request instead."), failed: true });
      setTyping(true);
      return;
    }
    const id = ++request.current;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tracks = stream.getTracks();
      if (id !== request.current) { tracks.forEach((track) => track.stop()); return; }
      const next = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      next.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      next.onstop = async () => {
        stopMeter();
        tracks.forEach((track) => track.stop());
        recorder.current = null;
        const type = mimeType.split(";")[0];
        const audio = await toBase64(new Blob(chunks, { type }));
        // Closing or typing meanwhile cancels the clip.
        if (id === request.current) void ask({ audio, mimeType: type });
      };
      recorder.current = next;
      next.start();
      startMeter(stream);
      setSeconds(0);
      setTyping(false);
      setProposals([]); setAnswers([]); setTranscript(""); setUnsupported([]);
      setPhase("recording");
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (id !== request.current) return;
      recorder.current = null;
      console.error("Could not record:", error);
      const missing = error instanceof DOMException && error.name === "NotFoundError";
      setStatus({
        text: missing ? t("No microphone was found. Type your request instead.") : t("The microphone is blocked. Allow it in your browser settings, or type instead."),
        failed: true,
      });
      setTyping(true);
    }
  };

  // Opening the assistant is the request to speak, so it listens at once.
  useEffect(() => {
    if (!context.isPreview) warmAssistant();
    void startRecording();
    return () => { request.current += 1; releaseMicrophone(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchToTyping = () => {
    request.current += 1;
    releaseMicrophone();
    setPhase("idle"); setStatus(null); setTyping(true);
  };

  const submitText = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() && phase === "idle") void ask({ text: text.trim() });
  };

  const manualEntry = () => {
    close();
    onManualEntry();
  };

  const change = (id: string, patch: Partial<Proposal>) => setProposals((current) => current.map((item) => item.id === id ? { ...item, ...patch, error: null } : item));

  const saveAll = async () => {
    setPhase("saving"); setStatus(null);
    const failed: Proposal[] = [];
    let { events } = latest.current.calendar;
    const edited = new Map<string, Transaction>();
    // In order, and on current records, because one action can depend on the one before it.
    for (const proposal of proposals) {
      const { action } = proposal;
      await new Promise((resolve) => window.setTimeout(resolve, SETTLE_MS));
      const current = latest.current;
      const calendar = { ...current.calendar, events, change: (next: EventChange) => {
        current.calendar.change(next);
        events = applyEventChange(events, next);
      } };
      const match = proposal.matches.find((item) => item.id === proposal.matchId) ?? null;
      const transaction = match && "transaction" in match.record ? edited.get(match.id) : undefined;
      try {
        if (!action.target && isIncomplete(proposal)) throw new Error(t("Fill in the missing details."));
        const result = await applyAction(action, match && transaction ? { ...match, record: { transaction } } : match, proposal.scope, { ...current, calendar });
        if (result) edited.set(String(result.id), result);
      } catch (error) {
        console.error("Could not save assistant action:", error);
        // Firestore errors carry a code and a technical message.
        const known = error instanceof Error && !("code" in error);
        failed.push({ ...proposal, open: true, error: known ? t(error.message) : t("This could not be saved. Try again.") });
      }
    }
    setProposals(failed);
    setStatus(failed.length ? { text: t("Some items were not saved."), failed: true } : { text: t("Saved."), done: true });
    setPhase("idle");
    if (failed.length || answers.length) return;
    const id = request.current;
    window.setTimeout(() => { if (id === request.current) close(); }, CLOSE_AFTER_SAVE_MS);
  };

  const busy = phase === "thinking" || phase === "saving";
  const proposalField = (proposal: Proposal, field: Field) => {
    const { action } = proposal;
    const id = `${proposal.id}-${field}`;
    const set = (patch: Partial<AssistantAction>) => change(proposal.id, { action: editAction(action, patch) });
    const options = field === "category" ? (action.transactionType ? TRANSACTION_CATEGORIES[action.transactionType] : [...new Set(Object.values(TRANSACTION_CATEGORIES).flat())]).map((value) => ({ value, label: t(value) }))
      : null;
    const required = (REQUIRED[action.kind] ?? []).includes(field);
    const invalid = required && !action[field];
    return (
      <Field key={field} label={t(FIELD_LABELS[field])} htmlFor={id} className={cn("min-w-0", field === "title" && "col-span-2")}>
        {options ? (
          <Select value={String(action[field] ?? "")} onValueChange={(value) => set({ [field]: value })}>
            <SelectTrigger id={id} aria-invalid={invalid}><SelectValue /></SelectTrigger>
            <SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
          </Select>
        ) : field === "amount" ? (
          <AmountField id={id} value={action.amount} onChange={(amount) => set({ amount })} />
        ) : field === "date" ? (
          <DatePicker id={id} compact clearable={!required} value={action.date ?? ""} aria-invalid={invalid} onChange={(date) => set({ date: date || null })} />
        ) : (
          <Input id={id} value={action[field] ?? ""} type={field === "title" ? "text" : "time"} aria-invalid={invalid}
            onChange={(event) => set({ [field]: event.target.value || null })} />
        )}
      </Field>
    );
  };

  const dayLabel = (day: string) => formatDay(day, language, { weekday: "short", day: "numeric", month: "short" });
  // Stored details start with a date key: 2026-12-16 15:00.
  const readableDetail = (detail: string) => detail.replace(/^\d{4}-\d{2}-\d{2}/, (day) => dayLabel(day));
  /** The details of a proposal as short parts; `own` marks text that is not translated. */
  const summaryParts = ({ action, matches, matchId, scope }: Proposal): { text: string; own?: boolean }[] => {
    const match = matches.find((item) => item.id === matchId);
    const repeats = match && "occurrence" in match.record && match.record.occurrence.event.repeat && !action.repeat;
    const times = [action.time, action.endTime].filter(Boolean).join("–");
    const detail = match && readableDetail(match.detail);
    const changes = [
      action.target && action.title && { text: action.title, own: true },
      action.transactionType && action.transactionType !== "Expense" && { text: t(action.transactionType) },
      action.category && { text: t(action.category) },
      action.date && action.kind !== "delete" && (action.date === context.todayDateKey ? { text: t("Today") } : { text: dayLabel(action.date), own: true }),
      times && action.kind !== "delete" && { text: times, own: true },
      action.endDate && action.endDate !== action.date && { text: `→ ${dayLabel(action.endDate)}`, own: true },
      action.repeat && { text: t(REPEAT_LABELS[action.repeat]) },
      action.repeat && action.repeatInterval > 1 && { text: `× ${action.repeatInterval}`, own: true },
      action.repeatUntil && { text: `→ ${dayLabel(action.repeatUntil)}`, own: true },
      action.reminderMinutes !== null && { text: action.reminderMinutes ? t("{count} minutes before", { count: action.reminderMinutes }) : t("At the start") },
      action.addToToday && { text: t("Add to today") },
      action.location && { text: action.location, own: true },
      action.note && { text: action.note, own: true },
    ];
    return [
      detail && { text: detail, own: true },
      repeats && { text: t(SCOPE_LABELS[scope]) },
      action.target && changes.some(Boolean) && action.kind !== "delete" && { text: "→", own: true },
      ...changes,
    ].filter((part): part is { text: string; own?: boolean } => Boolean(part));
  };

  const periodLabel = (question: AssistantQuestion) => {
    const { from, to } = questionPeriod(question, context.todayDateKey);
    const show = (day: string) => formatDay(day, language, { day: "numeric", month: "short", year: "numeric" });
    if (question.subject === "events" && !question.to) return null;
    return from && to ? from === to ? show(from) : `${show(from)} – ${show(to)}` : from ? `${show(from)} –` : to ? `– ${show(to)}` : null;
  };

  /** Short parts separated by a middle dot; the arrow between before and after needs none. */
  // The dot ends a part, so a wrapped line never starts with one.
  const dotted = (parts: { text: string; own?: boolean; key?: string }[]) => parts.map((part, index) => {
    const arrow = part.text === "→";
    const next = parts[index + 1];
    const dot = next && !arrow && next.text !== "→";
    return (
      <span key={part.key ?? index} className="max-w-full" data-arrow={arrow || undefined} data-i18n-ignore={part.own ? "true" : undefined}>
        {part.text}{dot && <span aria-hidden="true" className="ml-1.5">·</span>}
      </span>
    );
  });

  const kindIcon = ({ action }: Proposal) => {
    if (action.kind === "transaction_add" && action.category) return <CategoryIcon category={action.category} />;
    const entity = matchEntity(action);
    const Icon = action.kind === "delete" ? Trash2 : action.kind === "task_complete" ? CircleCheck
      : entity === "transaction" ? Wallet : entity === "event" ? CalendarDays : ListTodo;
    return (
      <span aria-hidden="true" className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full [&_svg]:h-[18px] [&_svg]:w-[18px]",
        action.kind === "delete" ? "bg-negative-soft text-negative" : "bg-primary-soft text-primary")}>
        <Icon />
      </span>
    );
  };

  const small = proposals.length > 0 || typing;
  const listening = phase === "recording";
  const mic = (
    <span className="relative inline-flex shrink-0">
      {listening && (
        <span ref={levelRing} aria-hidden="true"
          className="absolute inset-0 rounded-full bg-negative/25 transition-transform duration-75 [transform:scale(calc(1+var(--level,0)*0.6))] motion-reduce:hidden" />
      )}
      <Button
        size="icon"
        variant={listening ? "destructive" : small ? "secondary" : "default"}
        className={cn("relative rounded-full", small ? "bg-primary-soft text-primary hover:bg-primary-soft/80" : "h-16 w-16 shadow-elevated [&_svg]:size-6",
          listening && "bg-negative text-primary-foreground hover:bg-negative/90")}
        disabled={busy}
        aria-label={listening ? t("Stop recording") : t("Start recording")}
        onClick={() => listening ? recorder.current?.stop() : void startRecording()}
      >
        {listening ? <Square className="fill-current" /> : <Mic />}
      </Button>
    </span>
  );

  const heading = listening ? t("Listening...") : phase === "thinking" ? t("Working on it...") : status && !status.failed ? status.text : null;

  return (
    <Dialog open={open} onOpenChange={(next) => {
      // Closing mid-save would hide a failure. Saves finish once stored on this device, so this is brief even offline.
      if (!next && phase !== "saving") close();
    }}>
      <DialogContent>
        <DialogTitle className="sr-only">{t("Assistant")}</DialogTitle>
        <DialogDescription className="sr-only">{t("Add, change, or ask about your money, tasks, calendar, and time.")}</DialogDescription>

        <div className="flex min-w-0 flex-col gap-3 px-4 pt-3 sm:px-5 sm:pt-5">
          <div className="flex min-h-7 items-center gap-2 pr-10">
            <div role="status" className="flex min-w-0 items-center gap-2 text-lg font-semibold">
              {listening && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-negative motion-safe:animate-pulse" />}
              {phase === "thinking" && <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin text-primary" />}
              {status?.done && <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-positive" />}
              {heading && <p>{heading}</p>}
            </div>
            {listening && (
              <span className="num text-sm text-muted-foreground" data-i18n-ignore="true" aria-hidden="true">{`0:${String(seconds).padStart(2, "0")}`}</span>
            )}
          </div>
          {status?.failed && <Banner tone="negative" title={status.text} />}

          {phase === "thinking" && (
            <div className="flex flex-col gap-3" aria-hidden="true">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </div>
          )}

          {phase !== "thinking" && !transcript && !status?.failed && (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-muted-foreground">{t("Try saying")}</p>
              <ul className="flex flex-wrap gap-1.5">
                {EXAMPLES.map((example) => (
                  <li key={example} className="rounded-full border bg-surface-2/60 px-3 py-1.5 text-sm text-foreground"><q>{t(example)}</q></li>
                ))}
              </ul>
              <p className="text-xs text-subtle">{t("Requests are sent to Google Gemini. Your records are not.")}</p>
            </div>
          )}

          {transcript && (
            <blockquote className="break-words border-l-2 border-primary/40 pl-3 text-base text-foreground" data-i18n-ignore="true">{transcript}</blockquote>
          )}

          {unsupported.length > 0 && (
            <Banner title={t("Can't do this yet")}>
              <p className="text-foreground" data-i18n-ignore="true">{unsupported.map((part) => `“${part}”`).join(", ")}</p>
              <p className="mt-1">{t("I can add or change money entries, tasks and events, total, count, average or list your records, and forecast this month's or next month's spending.")}</p>
            </Banner>
          )}

          {answers.map(({ id, question, result }) => {
            const period = periodLabel(question);
            const scope = [
              { text: t(SUBJECT_LABELS[question.subject]) },
              question.transactionType && { text: t(question.transactionType) },
              question.category && { text: t(question.category) },
              question.measure === "average" && { text: t("Average") },
              question.measure === "largest" && { text: t("Largest") },
              question.keywords.length > 0 && { text: question.keywords.slice(0, 4).join(", "), own: true },
              question.subject !== "budget" && (period ? { text: period, own: true }
                : { text: question.subject === "events" ? t("Upcoming") : question.subject === "tasks" ? t("Any date") : t("All time") }),
            ].filter((part): part is { text: string; own?: boolean } => Boolean(part));
            return (
              <section key={id} className="overflow-hidden rounded-lg border bg-surface">
                <div className="flex flex-col gap-1 px-4 py-3">
                  <p className="flex flex-wrap gap-x-1.5 gap-y-1 text-xs text-muted-foreground">{dotted(scope)}</p>
                  {result.isFigure
                    ? <strong className="num text-xl font-semibold" data-i18n-ignore="true">{result.headline}</strong>
                    : <strong className="text-base font-semibold">{t(result.headline)}</strong>}
                </div>
                {result.rows.length > 0 && (
                  <ul className="max-h-64 divide-y overflow-y-auto border-t">
                    {result.rows.map((row, index) => (
                      <li key={index} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                        <span className="flex min-w-0 flex-col break-words">
                          <span data-i18n-ignore={row.isUserText ? "true" : undefined}>{row.isUserText ? row.label : t(row.label)}</span>
                          {(row.detail || row.note) && (
                            <small className="text-xs text-muted-foreground">
                              {row.detail && <span data-i18n-ignore="true">{readableDetail(row.detail)}</span>}
                              {row.detail && row.note && " · "}
                              {row.note && t(row.note)}
                            </small>
                          )}
                        </span>
                        {row.value && <span className="num shrink-0 font-medium" data-i18n-ignore="true">{row.value}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}

          {proposals.length > 0 && (
            <div className="divide-y overflow-hidden rounded-lg border bg-surface">
              {proposals.map((proposal) => {
                const { action } = proposal;
                const match = proposal.matches.find((item) => item.id === proposal.matchId);
                const repeats = match && "occurrence" in match.record && match.record.occurrence.event.repeat && !action.repeat;
                const label = t(action.kind === "delete" ? ENTITY_LABELS[action.entity!] : KIND_LABELS[action.kind]);
                const editable = proposal.fields.length > 0 || proposal.matches.length > 1 || Boolean(repeats);
                const ownTitle = match?.label ?? action.target ?? action.title;
                const incomplete = isIncomplete(proposal);
                return (
                  <section key={proposal.id} className="flex flex-col" aria-label={label}>
                    <div className="flex items-center gap-3 pl-3 pr-1">
                      {kindIcon(proposal)}
                      <button type="button" disabled={!editable} aria-expanded={editable ? proposal.open : undefined}
                        className="flex min-h-14 min-w-0 flex-1 items-center gap-2 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => setProposals((current) => current.map((item) => item.id === proposal.id ? { ...item, open: !item.open } : item))}>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
                          <span className={cn("text-xs font-medium", action.kind === "delete" ? "text-negative" : "text-muted-foreground")}>{label}</span>
                          {ownTitle && <strong className="text-base font-semibold" data-i18n-ignore="true">{ownTitle}</strong>}
                          <span className="flex flex-wrap gap-x-1.5 gap-y-1 text-xs text-muted-foreground">{dotted(summaryParts(proposal))}</span>
                        </span>
                        {action.amount && action.kind !== "delete" && (
                          <span className="num shrink-0 text-base font-semibold" data-i18n-ignore="true">{formatMoney(action.amount)}</span>
                        )}
                        {incomplete && <span className="shrink-0 rounded bg-caution-soft px-1.5 py-0.5 text-xs font-medium text-caution">{t("Needs details")}</span>}
                        {editable && <ChevronDown className={cn("h-4 w-4 shrink-0 text-subtle transition-transform duration-150", proposal.open && "rotate-180")} aria-hidden="true" />}
                      </button>
                      <Button variant="ghost" size="icon" className="shrink-0 text-subtle" aria-label={t("Discard")} disabled={busy}
                        onClick={() => setProposals((current) => current.filter((item) => item.id !== proposal.id))}><X /></Button>
                    </div>
                    {action.target && !match && <p className="px-3 pb-3 text-sm text-negative">{t("No match found. Say it another way, or discard this.")}</p>}
                    {proposal.open && (proposal.matches.length > 1 || repeats || proposal.fields.length > 0) && (
                      <div className="flex flex-col gap-2.5 border-t bg-surface-2/50 px-3 py-3">
                        {proposal.matches.length > 1 && (
                          <Select value={proposal.matchId} onValueChange={(matchId) => change(proposal.id, { matchId })}>
                            <SelectTrigger aria-label={t("Which one")}><SelectValue /></SelectTrigger>
                            <SelectContent>{proposal.matches.map((item) => (
                              <SelectItem key={item.id} value={item.id}><span data-i18n-ignore="true">{[item.label, readableDetail(item.detail)].filter(Boolean).join(" · ")}</span></SelectItem>
                            ))}</SelectContent>
                          </Select>
                        )}
                        {repeats && (
                          <Select value={proposal.scope} onValueChange={(scope) => change(proposal.id, { scope: scope as SeriesScope })}>
                            <SelectTrigger aria-label={t("Applies to")}><SelectValue /></SelectTrigger>
                            <SelectContent>{Object.entries(SCOPE_LABELS).map(([value, name]) => <SelectItem key={value} value={value}>{t(name)}</SelectItem>)}</SelectContent>
                          </Select>
                        )}
                        {proposal.fields.length > 0 && (
                          <div className="grid grid-cols-2 gap-2.5">{proposal.fields.map((field) => proposalField(proposal, field))}</div>
                        )}
                      </div>
                    )}
                    {proposal.error && <p className="px-3 pb-3 text-sm text-negative" role="alert">{proposal.error}</p>}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* One control strip in thumb reach: speak, type, save and manual entry share it. */}
        <div className="sticky bottom-0 mt-2 flex min-h-20 items-center gap-2 bg-surface px-4 pt-2 sm:px-5 sm:pb-5">
          {typing ? (
            <>
              {!proposals.length && (
                <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={t("Add manually")} title={t("Add manually")} onClick={manualEntry}>
                  <Plus />
                </Button>
              )}
              <form onSubmit={submitText} className="flex min-w-0 flex-1 gap-1.5">
                <Input autoFocus value={text} maxLength={2000} disabled={phase !== "idle"} enterKeyHint="send" aria-label={t("Type a request")} placeholder={t("Type a request")}
                  className="min-w-0 rounded-full px-4" onChange={(event) => setText(event.target.value)} />
                <Button type="submit" size="icon" className="shrink-0 rounded-full" aria-label={t("Send")} disabled={phase !== "idle" || !text.trim()}><ArrowUp /></Button>
              </form>
              {mic}
            </>
          ) : proposals.length > 0 ? (
            <>
              <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={t("Type instead")} disabled={busy} onClick={switchToTyping}><Keyboard /></Button>
              <Button className="min-w-0 flex-1" disabled={phase !== "idle"} onClick={() => void saveAll()}>
                {phase === "saving" ? t("Saving...") : proposals.length === 1 ? t("Save") : t("Save all")}
              </Button>
              {mic}
            </>
          ) : (
            <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={t("Type instead")} disabled={busy} onClick={switchToTyping}><Keyboard /></Button>
              {mic}
              <Button variant="ghost" className="min-w-0 justify-self-end whitespace-normal px-2 text-left text-sm leading-tight text-muted-foreground" onClick={manualEntry}>
                <Plus />{t("Add manually")}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default VoiceAssistant;
