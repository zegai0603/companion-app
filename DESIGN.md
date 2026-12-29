# Sophos Interface System

The implementation-facing companion to `PRODUCT.md`: the tokens, primitives and patterns every screen is built from. React 19, Radix and Tailwind 3 with local shadcn-style primitives; no canvas or WebGL runtime.

## Tokens

All tokens live in `src/styles/index.css` (the only stylesheet) as HSL channels and are mapped in `tailwind.config.js`. Components use token classes only: no raw Tailwind palette colours, hex values or arbitrary colours.

| Role | Classes |
| --- | --- |
| Page, surfaces | `bg-background`, `bg-surface`, `bg-surface-2` |
| Text | `text-foreground`, `text-muted-foreground`, `text-subtle` |
| Lines | `border` (default colour), `divide-y`, `border-input` for fields |
| Brand accent | `primary`, `primary-soft`, `primary-foreground`, `ring` |
| State | `positive`, `caution`, `negative`, each with a `-soft` background |
| Categories | `category-1` … `category-8` (via `getCategoryColor` / `CategoryIcon`) |

Charts read the same variables at runtime and redraw when the resolved theme changes (`useTheme().resolvedTheme`).

- **Type**: IBM Plex Sans 400/500/600. Scale `text-xs` 12, `text-sm` 13, `text-base` 15, `text-lg` 17, `text-xl` 22, `text-display` 40px. `.num` gives tabular figures and goes on every amount.
- **Radius**: `rounded` 4px (chips, small marks), `rounded-md` 8px (controls), `rounded-lg` 14px (surfaces, sheets), `rounded-full`.
- **Elevation**: `shadow-elevated` only, for popovers, sheets, toasts and the dock's add button. Surfaces in the page have a border and no shadow.
- **Breakpoints**: phone by default, `sm` 600px (dialogs centre), `lg` 1024px (left rail, wider content). No other breakpoints.
- **Spacing**: 4px base. Page sections are 16px apart on phones and 24px from 600px (`PageStack`).
- **Material**: `.hero-surface` (deep ink `--hero` with a hairline `--hero-line` edge) plus `<ContourPattern>` (decorative topographic lines) on the Today hero and the sign-in band only.
- **Motion**: 150–200ms colour, press and sheet transitions; `prefers-reduced-motion` removes them.

## Shell

- Phones: a sticky header (mark, screen title, save status, bell, avatar) and a bottom dock with Today, Money, the centre add button (56px, plus icon, labelled "New entry"), Tasks and Calendar, safe-area aware. The add button opens a menu: Add manually or Voice assistant.
- From 1024px: a 240px left rail with the wordmark, a "New entry" button with the same menu and Today, Money, Tasks, Calendar and Insights; the header keeps the title, save status, bell and avatar.
- Insights opens from an icon button beside Money's subtabs (and the trend sheet's button). It is not in the dock.
- The save-status icon appears only while offline (cloud-off), syncing (cloud-upload) or after a failed sync (cloud-alert in `caution`); its popover explains the state and offers `Retry sync` per failed entry.
- The viewport resizes with the on-screen keyboard (`interactive-widget=resizes-content`), so bottom sheets stay above it.
- Money adds a month switcher row under the header. Other destinations always show the current month.
- The avatar opens the profile menu: identity, all-time totals, Theme (light/dark/system), Language (EN/中文), Daily limit (Dynamic/Fixed/Personal), Task reminders (Off/On, then a Today / 1 day / 3 days / 1 week window) and Sign out. The popover scrolls when taller than the screen.
- The last destination, Money subtab and each destination's scroll position are remembered.

## Primitives (`src/components/ui`)

| Primitive | Use |
| --- | --- |
| `Button` | Variants default, secondary, outline, ghost, destructive, link; sizes default (44px), sm, icon, icon-sm |
| `PageStack`, `PageSection`, `SectionHeader` | Page rhythm; section title with count and one trailing action |
| `List`, `ListRow` | The one row pattern: leading visual, title, one meta line, trailing value or control, optional 3px `edge` |
| `MetricStrip` | 2–4 label-over-value cells; at most one per view |
| `ProgressBar` + `budgetTone` | Budget and plan progress; under 80% positive, 80–100% caution, over 100% negative; optional month marker |
| `Ring`, `Sparkline` | Single-goal progress; small daily bars with a limit line (the last seven days, on the hero and larger in the trend sheet with a per-day label row). Bars can carry their own `limit`, which draws a stepped line |
| `ContourPattern` | Decorative contour lines behind `.hero-surface` content |
| `EmptyState`, `Skeleton`, `ListSkeleton`, `Banner` | Empty, loading and inline notice/error states |
| `useToast` | Save confirmations, errors, and Undo after deletes and completions |
| `Dialog` | Bottom sheet on phones, centred dialog from 600px; `DialogBody` scrolls, `DialogFooter` sticks |
| `Field`, `Input`, `Textarea`, `Select`, `Checkbox` | Forms; 44px fields, inline errors under the field. `Select` menus highlight the chosen row in `primary-soft` with a check |
| `Calendar`, `DatePicker`, `MonthPicker`, `DayOfMonthPicker` | The only date controls: a token-styled month grid (Monday-first in Chinese, Sunday-first in English, today dotted, selected filled, out-of-range days disabled, arrow-key navigation) in a popover. No native date or month inputs |
| `AmountInput`, `DateChips`, `CategoryPicker` | Capture: large amount field, Today/Yesterday/Pick a date (opens `Calendar`), four-column category grid sorted by use |
| `ToggleGroup`, `Tabs` | Segmented control for 2–4 options; subtab rail |
| `DropdownMenu`, `Popover`, `AlertDialog` | Overflow actions; bell and profile; confirmation only for bulk or irreversible actions |

Shared app components: `TransactionRow` (every transaction), `VoiceAssistant` (the assistant sheet), `CaptureSheet` (manual create and edit), `TodayView`, `AppNav` (dock and rail), `SaveStatus`, `ProfileMenu`, `Notifications`.

## Patterns

- **Assistant**: Voice assistant in the add menu is the only way to a microphone in the app; do not add per-feature mics. It opens a `Dialog` that starts listening at once. The heading carries the state: a pulsing `negative` dot and elapsed time while listening, a spinner with skeleton lines while working, a `positive` check once saved. Before anything is said, the examples sit as quoted pills. What was heard shows as a quote with a `primary` left rule. Proposals share one bordered list: a tinted type icon (the category icon for money), the action label, title and dotted details, the amount right-aligned, a `caution` "Needs details" chip when something is missing, and a row that expands into the fields. Answers are a bordered card: the filters it used, the figure, then rows with readable dates. Parts it cannot do appear in an info `Banner` ("Can't do this yet") with what it can do; errors use the `negative` banner. One sticky control strip at the bottom holds the keyboard (Type instead), the microphone (large `primary` circle; a `negative` stop square whose ring swells with the voice level while recording (hidden under reduced motion); smaller once proposals show), Save or Save all, and "Add manually" (opens the capture sheet), so speaking, stopping and saving share one thumb position.
- **Capture**: "Add manually" opens the capture sheet on the last used type. Money: amount (focused), required description, date chips, then tapping a category saves. Task: title, "Do it today" (on), due date. Editing a transaction reuses the sheet with Delete and Save changes.
- **Calendar**: events use the task-group colour tokens and always show a title. Today's date is filled `primary`; the current-time line is `primary`. Month cells show up to three items and "+N", with the selected day listed below; Week and Day share one scrolling hour grid snapping to 15 minutes. Tasks are dashed so they read as different from events. Search and import sit in one ⋯ menu, and `Today` appears only when another day is selected. Anything draggable can also be done in the event sheet.
- **Spending trend sheet**: leads with the answer, the month-end figure in `text-display` with its under/over-budget line, then one bar (spent solid `primary`, the expected rest `primary/30`, or `negative/40` past a marked budget). Then two quiet `text-xs` lines: the average a day, days left and upcoming payments, and next month's forecast. No metric boxes; the daily bars and the cumulative chart follow.
- **Delete and complete**: immediate, with an Undo toast. `AlertDialog` is kept for bulk or irreversible actions only.
- **Amounts**: `formatMoney` everywhere. Income is green with a plus, spending carries a real minus sign, savings and investments are unsigned.
- **Dates**: `formatDate` with the active locale; "Today", "Yesterday" and "Tomorrow" in lists.
- **Errors**: plain language with a next step, as a `Banner` in the form or a negative toast.
- **Empty states**: one line saying what is empty and one saying what to do.

## Content and localization

Every visible string, placeholder, title and ARIA label goes through `t("English source", params)` from `src/lib/i18n.tsx`. Simplified Chinese lives in `src/locales/zh-CN/*.ts`, one file per area, one entry per line. Runtime keys (category names, navigation labels) are listed with `i18nKey("…")`. `npm run check:i18n` fails on missing, unused or conflicting entries. User-entered values are never translated.

## QA contract

Frontend changes need `npm run typecheck`, `npm run build`, `npm run check:i18n` and the Playwright suite (`npm run test:playwright`), plus a visual pass at 320, 390 and 1440px in light and dark and in both languages. No destination may scroll sideways.
