# Project Structure

Last reviewed: 2026-12-15

## Stack Snapshot
- Frontend runtime: React 19 + Vite
- Styling: Tailwind CSS with design tokens as CSS variables in `src/styles/index.css` (the only stylesheet)
- Component layer: local shadcn/ui-style primitives in `src/components/ui`
- Copy: keyed English / Simplified Chinese strings via `src/lib/i18n.tsx` and `src/locales/zh-CN/`
- Routing: `react-router-dom`
- Data/auth: Firebase Auth + Firestore
- Backend automation: Firebase Cloud Functions v2 in TypeScript
- Hosting/deploy: Firebase Hosting, Firestore rules/indexes, GitHub Actions

## Repository Map
```text
financial-tracker/
|-- PRODUCT.md                      canonical design context
|-- DESIGN.md                       tokens, primitives and patterns
|-- data-migration/
|-- docs/
|   |-- README.md
|   |-- business/business-structure.md
|   |-- design/budget-tracker-style-inspiration.md
|   |-- design/design-qa.md
|   `-- engineering/project-structure.md
|-- index.html
|-- eslint.config.js
|-- playwright/                     browser specs against the preview routes
|   `-- emulator/                   Firestore emulator config, open test rules and the signed-in dashboard helper
|-- playwright.config.ts
|-- scripts/check-i18n.mjs          translation coverage check
|-- src/
|   |-- App.tsx                     routes and splash
|   |-- main.tsx                    providers: language, theme, toast
|   |-- firebaseConfig.js           Firebase app, auth, Firestore with persistent multi-tab cache
|   |-- styles/index.css            design tokens and base styles
|   |-- dev/dashboardPreview.ts     preview fixtures
|   |-- locales/zh-CN/*.ts          Chinese strings per area
|   |-- lib/                        formatters, categories, i18n, preferences, data helpers
|   |   |-- transactionActions.ts   ledger writes (add, remove, replace)
|   |   |-- localSaves.ts           pending-save receipts, recovery and queued writes
|   |   |-- calendar.ts, useCalendar.ts, ics.ts
|   |   `-- assistant.ts            assistant client, matching, saving, answers
|   |-- types/types.ts
|   `-- components/
|       |-- ui/                     shared primitives
|       |-- Dashboard.tsx           app shell and data subscriptions
|       |-- AppNav.tsx              phone dock and desktop rail
|       |-- VoiceAssistant.tsx      assistant sheet behind the add menu's Voice assistant
|       |-- CaptureSheet.tsx        manual create/edit sheet
|       |-- SaveStatus.tsx          header offline/sync icon
|       |-- TodayView.tsx
|       |-- today/                  spending trend sheet, events, personal note
|       |-- TransactionRow.tsx
|       |-- ProfileMenu.tsx
|       |-- Notifications.tsx
|       |-- MoneyWorkspace.tsx, Budget.tsx, Ledger.tsx, RecurringTransactions.tsx, Goals.tsx
|       |-- money/                  budget and recurring data and sheets
|       |-- goals/                  goal data, math, chart and sheets
|       |-- TasksWorkspace.tsx
|       |-- tasks/                  task tabs, rows, sheets and hooks
|       |-- Calendar.tsx
|       |-- calendar/EventEditor.tsx
|       |-- Stats.tsx
|       |-- insights/               period logic, summary, charts, drilldown
|       |-- auth/                   sign-in, sign-up, password reset
|       |-- SophosIcons.tsx
|       `-- ThemeProvider.tsx
|-- functions/
|   |-- src/
|   |   |-- index.ts                triggers, scheduled jobs, backup
|   |   |-- assistant.ts            Gemini callable
|   |   |-- reminders.ts            minute reminder check
|   |   |-- telegram.ts             Telegram sender
|   |   |-- taskReminders.ts        due-soon web push
|   |   |-- googleCalendar.ts       publish events to Google Calendar
|   |   |-- dates.ts
|   |   `-- shared/                 pure code also imported by the web app
|   |       |-- calendar.ts
|   |       `-- assistant.ts
|   `-- test/*.cjs                  node:test suites
|-- public/                         icons (incl. maskable), manifest, push service worker, privacy.html
|-- .github/workflows/
|-- firebase.json, .firebaserc, firestore.rules, firestore.indexes.json
|-- package.json, tsconfig.json, vite.config.js
`-- tailwind.config.js
```

## Frontend Ownership

### App shell
- `index.html`: browser and installed-app metadata (title `Sophos`, theme colour matching the app background, icons, manifest). The viewport meta has `interactive-widget=resizes-content`, so the on-screen keyboard resizes the page and bottom sheets stay above it.
- `public/manifest.webmanifest`: name, standalone display, regular and maskable (`sophos-icon-maskable-512.png`) icons, and the app shortcuts Speak (`/dashboard?open=assistant`), Calendar and Tasks.
- `src/firebaseConfig.js`: Firestore with a persistent, multi-tab local cache, so data and queued writes survive reloads and offline use.
- `src/main.tsx`: mounts `LanguageProvider` > `ThemeProvider` > `ToastProvider` > `App` and imports `src/styles/index.css`.
- `src/App.tsx`: auth-gated routing, the DEV-only preview routes `/preview/dashboard` and `/preview/dashboard-empty`, and the splash screen.
- `src/styles/index.css`: every colour, shadow and radius token for light and dark, the IBM Plex Sans import, base element styles, `.num`, `.hero-surface` and reduced-motion handling. `tailwind.config.js` maps the tokens and replaces Tailwind's default type scale, radii, shadows and breakpoints (`sm` 600px, `lg` 1024px).
- `src/components/ThemeProvider.tsx`: light / dark / system theme (default system), stored under `vite-ui-theme`, exposes `resolvedTheme` so charts can redraw, and keeps the browser theme colour in sync.
- `public/privacy.html`: static privacy page, linked from the Google sign-in (OAuth consent) screen; keep it in step with what the app sends to Google.
- `public/firebase-messaging-sw.js`: push service worker (Firebase Messaging compat SDK from gstatic, version kept in step with `package.json`) that shows reminders while the app is closed and opens their link when tapped. Scope `/firebase-cloud-messaging-push-scope`, so it does not control app pages.
- `src/components/Dashboard.tsx`: the authenticated shell. Reads `?open=<destination>` or `?open=assistant` once (reminder links, app shortcuts) and strips it from the URL. It owns the Firestore subscriptions (month transactions, budgets with previous-month carry-over, recurring rules, tasks, profile, notifications, and through `useCalendar` events), recurring-rule materialization, the local-day key and midnight rollover, the remembered destination / Money subtab / daily-limit mode, per-destination scroll memory, the sticky header (title, save status, bell, avatar, Money's month switcher), the assistant sheet, the capture sheet and delete-with-Undo for transactions. Destinations other than Today are lazy-loaded, as is the assistant, whose chunk is fetched right after mount so the first tap records at once.
- `src/components/AppNav.tsx`: `DESTINATIONS` (dock: Today, Money, Tasks, Calendar) and `SECONDARY_DESTINATIONS` (Insights, reached from other screens). `BottomDock` (phones: Today, Money, the centre add button, Tasks, Calendar) and `SideRail` (from 1024px: New entry button, the four destinations and Insights). Both add controls share `AddMenu`: Add manually opens `CaptureSheet`, Voice assistant opens `VoiceAssistant`.
- `src/components/SaveStatus.tsx`: header icon that appears only while offline, syncing pending saves or holding failed ones, with a popover and `Retry sync`.
- `src/components/ProfileMenu.tsx`: avatar popover with identity, all-time totals and the Theme, Language, Daily limit (Dynamic, Fixed, Personal) and Task reminders (Off / On, due-soon window) settings, plus Sign out. Scrolls inside the popover when taller than the screen.
- `src/components/Notifications.tsx`: bell popover; tapping a notice marks it read, Mark all read batches the rest.
- `src/dev/dashboardPreview.ts`: populated and empty fixtures for the preview routes. The populated fixture carries three months of `spendingHistory` (light weekdays, heavier weekends) so Personal is ready there; the empty one has none, so it shows the Dynamic fallback.

### Capture and Today
- `src/components/CaptureSheet.tsx`: the manual entry sheet, opened from "Add manually" in the assistant sheet. One sheet for Expense, Income, Saving (Savings or Investment) and Task, remembering the last type; tap-a-category-to-save; also the transaction edit sheet with Delete. Writes through `src/lib/transactionActions.ts` and `src/lib/taskActions.ts`.
- `src/components/TodayView.tsx`: safe-to-spend hero (dynamic or fixed limit, seven-day sparkline that opens the trend sheet, month runway, weekday-average fallback without a budget), today's activity, today's events, Focus tasks with one-tap completion and inline add, and Budgets to watch.
- `src/components/today/TodayEvents.tsx`: today's events above Focus; renders nothing on an empty day.
- `src/components/today/SpendingTrendSheet.tsx`: the month's spending trend (month-end figure with a spent/expected/budget bar, the hero's seven days as larger bars with per-day labels, then `PaceChart` against budget pace). Lazy-loaded on first open so Today itself never loads Chart.js. Under Personal it shows the forecast and the habit-shaped pace.
- `src/components/today/PersonalNote.tsx`: the line stating what Personal learned, or that it is still using Dynamic; shared by the trend sheet and Insights.
- `src/components/TransactionRow.tsx`: the single transaction row used on Today, in the Ledger and in Insights.

### Money
- `src/components/MoneyWorkspace.tsx`: Budget / Ledger / Recurring / Goals subtabs with the Insights icon button beside them; the active subtab is owned by the shell so Today can deep-link.
- `src/components/Budget.tsx` with `money/budgetData.ts` and `money/BudgetSheets.tsx`: budget strip, category progress, Set aside section, add/edit/remove sheets, carried-over budget copy, duplicate-document consolidation and templates (apply, save, delete). Deterministic `YYYY-MM_categoryKey` document ids.
- `src/components/Ledger.tsx`: day-grouped ledger with search, type filter and row menus.
- `src/components/RecurringTransactions.tsx` with `money/RecurringSheet.tsx` and `money/recurringSchedule.ts`: rule list sorted by next run, add/edit sheet, schedule wording, next-date maths and the days a rule still owes (`getOwedDays`, which the dashboard posts).
- `src/components/Goals.tsx` with `goals/goalData.ts` (primary-goal subscription, legacy multi-goal migration, twelve-month history), `goals/goalMath.ts` (contribution and pace maths shared with `src/lib/goalPlanning.ts`), `goals/GoalProgressChart.tsx`, `goals/GoalSettingsSheet.tsx` and `goals/ContributionSheet.tsx`.

### Tasks
- `src/components/TasksWorkspace.tsx`: entry that receives tasks from the shell, subscribes to task groups, runs day-rollover carry-over and repeating-task reopening, and renders the subtabs.
- `src/components/tasks/`: `TodayTab`, `AllTab`, `PlanTab`, `CompletedTab`; `TaskComposer` and `DueChoice`; `TaskRow` and `SortableTaskList` (dnd-kit with a grip handle); `TaskEditSheet`; `GroupsSheet` and `GroupBits` (token colours for stored group values); `PlanCard` and `PlanNodeSheet`; `TasksContext`; hooks `useTaskLists`, `useTaskActions`, `useTaskWrites`, `useTaskGroups`; `taskUi.ts` for labels and urgency classes.
- `src/lib/tasks.ts`: scheduling, due metadata (`dayDelta`, `tone`), ordering, the day's housekeeping (`normalizeTasksForToday`: carry-over, reopening repeats, due-soon promotion) and plan-tree helpers. `Dashboard.tsx` runs it through `useTaskNormalization` on every destination.
- `src/lib/taskActions.ts`: task creation order (including an optional `dueTime`, kept only with a due date), completion and restore patches shared by Today, the capture sheet, Tasks and the assistant.

### Calendar
- `src/components/Calendar.tsx`: Month / Week / Day / Agenda views, dnd-kit move and resize (15-minute snap), dashed due tasks, and the ⋯ menu with search, `.ics` import and Google Calendar publishing (with its disconnect confirmation and broken-link banner). Lazy-loaded.
- `src/lib/googleCalendar.ts`: `useGoogleCalendarStatus` (reads `users/{uid}/integrations/googleCalendar`) and the connect and disconnect callables.
- `src/components/calendar/EventEditor.tsx`: the event sheet (title, all-day or times, colour, place, note, repeat, reminder) and the This / Following / All scope choice for series.
- `functions/src/shared/calendar.ts`: the only implementation of event dates, recurrence, validation, event/task reminder times and which tasks join Today (`shouldJoinToday`). Pure code compiled into both the functions and the web app, so both agree. Nothing in `functions/src/shared/` may import Firebase or Node modules.
- `src/lib/calendar.ts`: web-only helpers over the shared rules: series edits (`planEventChange`), drag results, overlap columns and labels.
- `src/lib/useCalendar.ts`: one live event subscription owned by Dashboard, loading events whose `lastDay` is on or after the start of the current month and widening only when the user looks further back. Saves set `lastDay` and `nextReminderAt`.
- `src/lib/ics.ts`: `.ics` parser plus `calendarTexts`, which reads a plain `.ics` or every `.ics` in a `.zip` (stored or deflated, via `DecompressionStream`). Event ids derive from the file's UID, so a repeated import updates instead of duplicating.

### Assistant
- `src/components/VoiceAssistant.tsx`: the assistant sheet: a `{ ping: true }` call on open that starts the `assistant` function while the user speaks (the function answers it before reading any input), recording on open (at most 60 seconds, released on stop, close, unmount and failed start), typed requests, one-line editable proposals, answers, and "Add manually", which opens the capture sheet.
- `src/lib/assistant.ts`: the callable client, title matching, `applyAction` (reusing `transactionActions`, `taskActions` and calendar writes; new transactions and tasks go through `localSaves`) and `answerQuestion`, which computes answers in the app from stored records. No embeddings or vector index.
- `functions/src/shared/assistant.ts`: category lists, the Gemini instructions and response schema, action and question types, and the sanitizer applied to every model reply, including which details each kind of action can store.

### Offline saves
- `src/lib/localSaves.ts`: `saveLocally` writes a browser receipt (`sophos-pending-save:{uid}:{id}` with `id`, `uid`, `path`, `entry`, `transaction`, `failed`), resolves once the Firestore cache holds the entry and removes the receipt when the server confirms. Recovery on load and `retryLocalSave` check the server in a transaction before writing; `cancelLocalSave` drops a receipt on delete or edit. `whenCached` resolves once the device's cache shows a change. `queueWrite` is how every other write is made: it never awaits the server (whose answer never comes offline) and reports a later refusal to `subscribeSyncFailures`, which `Dashboard.tsx` turns into a toast. Receipts are scoped to the signed-in user and to `users/{uid}/transactions` or `users/{uid}/tasks` paths.
- `src/lib/transactionActions.ts`: `newTransaction` (UUID-plus-timestamp id), `addTransaction` (through `saveLocally`), `removeTransaction` and `replaceTransaction` by id, as one `arrayRemove`/`arrayUnion` batch of the cached copy (no transaction, so they work offline). All manual and assistant ledger writes go through it; recurring posting in `Dashboard.tsx` queues its own batch once the server has confirmed the rules.

### Insights
- `src/components/Stats.tsx`: Insights page.
- `src/components/insights/`: `period.ts` (period ranges, remembered period, data loading for the period and the one before), `leadSentence.ts`, `PeriodControl.tsx`, `CategoryBreakdown.tsx`, `PaceChart.tsx` (Chart.js, token colours, theme-aware; an optional `habit` profile shapes a month's pace line, and an optional `forecast` path draws the running month's forecast line) and `Drilldown.tsx`.

### Auth
- `src/components/auth/AuthLayout.tsx` (ink band or panel with contour lines, language switch), `SignIn.tsx`, `SignUp.tsx`, `PasswordInput.tsx`, `ResetPasswordDialog.tsx` and `authErrors.ts` (Firebase error codes to plain messages).

### Shared support files
- `src/components/ui/*`: primitives listed in `DESIGN.md` (button, dialog sheet, list row, metric strip, progress bar, ring, sparkline, contour pattern, calendar, date/month/day-of-month pickers, toast, amount input, date chips, category picker, field, banner, empty state, skeleton, tabs, toggle group, select, dropdown menu, popover, alert dialog, checkbox, input, textarea, label, page, section header).
- `src/lib/format.ts`: the only money, percentage, date and time formatters, plus `getMonthId` and `toDate`.
- `src/lib/categories.tsx`: transaction types, category lists, savings budget categories, category icons and colours.
- `src/lib/i18n.tsx`: `LanguageProvider`, `useLanguage`, `useT`, `translate`, `i18nKey`; language stored under `sophos-language`.
- `src/locales/zh-CN/`: one Chinese dictionary per area (common, today, money, goals, tasks, insights, auth, calendar, assistant), merged in `index.ts`.
- `src/lib/taskReminders.ts`: `useTaskReminders`, called once in `Dashboard.tsx` and passed to the profile menu. Probes web push support (iPhone/iPad Safari tabs report needs-install), requests permission, registers `public/firebase-messaging-sw.js`, gets the FCM token and writes `users/{uid}/pushDevices/{deviceId}`; refreshes the token, window and language on every visit; forwards foreground pushes to a toast. The device id and on/off state live under the `sophos:task-reminders` preference.
- `src/lib/preferences.ts`: `usePreference` and category-use ordering, stored under `sophos:` keys. `migrateCompanionStorage`, run once from `main.tsx` before render, moves keys saved under the old `companion` prefix; remove it from mid-2027, once every device has opened Sophos.
- `src/lib/spendingProfile.ts`: pure Personal daily-limit maths over daily totals: learning the weekly profile, the weighted allowance, each day's limit so far this month (`personalDayLimits`), cumulative pace shares and the no-budget usual spend. Free of Firebase and `@` imports so Playwright specs can import it directly.
- `src/lib/spendingForecast.ts`: the spending forecast for this month or next (`forecastMonth`): usual days from the weekly rhythm without recurring postings (`habitProfile`, which also gives the Personal profile), recurring rules due (`isRuleDueOn`, shared with `money/recurringSchedule.ts`) and yearly payments found in past years' same month.
- `src/lib/useSpendingProfile.ts`: loads the three month documents before the current month, plus this month and next in each of the two years before, once per month; merges the live current-month ledger (keeping the last one while Money browses another month) with the recurring rules; and returns the profile, per-day totals (which the seven-day bars use for days in last month), this month's and next month's forecasts, and the data they are built from (for the assistant's own forecasts). Called once in `Dashboard.tsx` and passed to Today, the trend sheet, Insights, the profile menu and the assistant. In preview, history entries from before the three months stand in for past years.
- `src/lib/goalPlanning.ts`: primary-goal selection and required-contribution maths used by Goals and Budget.
- `src/types/types.ts`: frontend data contracts.

## Backend Ownership
- `functions/src/index.ts`: entry point. Defines `promoteDueSoonTaskToToday` (task write trigger), `promoteDueSoonTasksToToday` (07:55 job), `updateLifetimeTotals` (ledger write trigger) and `scheduledFirestoreBackup` (02:00 job), and re-exports `assistant`, `sendDueReminders`, `confirmTaskRemindersOn` and the five Google Calendar functions.
- `functions/src/assistant.ts`: owner-only `assistant` callable that sends one recording or text to Gemini and returns a sanitized reply; it does not touch Firestore.
- `functions/src/reminders.ts`: `sendDueReminders` (every minute).
- `functions/src/telegram.ts`: the Telegram secrets (including the owner UID shared with the assistant and reminders) and `sendTelegramMessage` (one attempt, 20-second timeout, never retried).
- `functions/src/taskReminders.ts`: `sendDueSoonTaskReminders` (one push per device, called by the 07:55 job) and `confirmTaskRemindersOn` (push when a device registers), plus the pure task selection and message text.
- `functions/src/googleCalendar.ts`: `googleCalendarConnect` and `googleCalendarDisconnect` (callables), `googleCalendarCallback` (HTTPS, Google's OAuth redirect), `publishAllOnConnect` (trigger on `googleCalendarLinks/{uid}`, copies every event when a new token arrives) and `publishEventToGoogle` (event write trigger, retried for a day; so is the full publish, unless the link was since replaced), plus the pure `toGoogleEvent` mapping.
- `functions/src/dates.ts`: `YYYY-MM-DD` date-key helpers and `APP_TIME_ZONE` (Asia/Kuala_Lumpur).
- `functions/src/shared/`: see Calendar and Assistant above.

Cloud Scheduler jobs (exactly three, the free allowance per billing account; fold new daily work into an existing job instead of adding a fourth):

- `scheduledFirestoreBackup`, 02:00 Asia/Kuala_Lumpur: exports Firestore to `gs://{projectId}-firestore-backups/{YYYY-MM-DD}`, waits until the export finishes and sends a Telegram message if it fails. One-time setup (done for `your-project-id`): the bucket in `asia-southeast1` with uniform access, public access prevention and a 30-day delete rule; `roles/datastore.importExportAdmin` on the project for the functions runtime account; `roles/storage.admin` on the bucket for that account and the Firestore service agent. Restore with `gcloud firestore import gs://{bucket}/{date}`.
- `promoteDueSoonTasksToToday`, 07:55: promotes due-soon tasks of every user into Today, then sends the due-soon web pushes.
- `sendDueReminders`, every minute: sends due event and task reminders to Telegram for the owner.

Triggers and callables:

- `promoteDueSoonTaskToToday`: on any task write, keeps `nextReminderAt` in step with `dueDate` / `dueTime` (leaving an already-due reminder to `sendDueReminders`), then promotes the task if it is newly due soon.
- `updateLifetimeTotals`: keeps `lifetimeSpending`, `lifetimeSavings` and `lifetimeNetSavings` on `users/{uid}` in step with ledger writes by recounting every month document in a transaction, so repeated or overlapping events cannot make them drift.
- `confirmTaskRemindersOn`: confirmation push when a device registers.
- `assistant`: callable for the assistant.

There is no server-side goal allocation; goal documents are written only by the app. The backend does not generate daily budget notifications. Future notification writers should create event-based or exception-based documents, not scheduled daily spending-limit reminders.

## Data and Runtime Boundaries

### Frontend
- owns auth session awareness
- owns the app language preference locally through `src/lib/i18n.tsx`; this preference changes presentation only and does not write Firestore data
- owns most real-time Firestore subscriptions
- owns transaction creation/editing UX
- currently owns recurring transaction materialization
- owns goal-planning projections and advice from goal settings plus ledger history
- owns the goal-linked monthly budget recommendation by combining the active primary goal with current-month income
- owns monthly budget writes under deterministic `YYYY-MM_categoryKey` document ids so each category/month pair maps to one budget document
- owns client-side cleanup for older duplicate budget documents in the viewed month by merging duplicate category amounts into the deterministic document and deleting the superseded rows
- migrates legacy goal documents into the primary goal document when the goals workspace loads, and owns every goal write
- owns the global task workspace, including day rollover and repeating-task reopening
- owns optional task plan-tree fields in `users/{uid}/tasks/{taskId}`; plan nodes share the task collection and are separated by `planNodeType`, so no additional Firestore collection is introduced
- owns calendar events, including `lastDay` and `nextReminderAt` on every save
- owns pending-save receipts in browser storage and the Firestore local cache
- runs the assistant's proposals through the same writes as the forms and answers its questions from stored records
- reads the backend-owned `autoTodayPromotedForDate` and `nextReminderAt` task fields passively, but does not use them for task UI state

### Backend
- owns derived aggregate updates (lifetime totals)
- owns task reminder delivery through Firebase Cloud Messaging: reads `pushDevices` and `tasks`, writes `lastReminderSentForDate` / `lastReminderSentAt` on the device and deletes devices whose token is no longer registered
- promotes due-soon tasks while the app is closed (`autoTodayPromotedForDate`, `todayDateKey`, `todayOrder`) and owns each task's `nextReminderAt`
- owns Telegram delivery (timed reminders, backup failure) using `TELEGRAM_BOT_TOKEN`, `TELEGRAM_DAILY_TODO_CHAT_ID` and `TELEGRAM_DAILY_TODO_USER_ID`. Reminders advance `nextReminderAt` when claimed
- owns the Gemini call; `GEMINI_API_KEY` never reaches the browser
- owns Google Calendar publishing: the refresh token stays in server-only `googleCalendarLinks/{uid}`, and functions write `users/{uid}/integrations/googleCalendar`, which the app only reads

If recurring transactions move server-side in the future, update both this document and `docs/business/business-structure.md`.

## Configuration Files
- `package.json`: scripts `dev`, `build`, `lint`, `typecheck` (`tsc --noEmit`), `check:i18n`, `test:playwright` and `test:emulator` (the whole suite inside a local Firestore emulator, through `npx firebase-tools`; needs Java 21); Volta pins Node 22.
- `.claude/launch.json`: local dev-server launch description for agent preview tooling.
- `eslint.config.js`: flat config for the JavaScript and TypeScript outside `functions/`, with the TypeScript and React hook rules.
- `playwright.config.ts`: specs in `playwright/` against the preview routes on port 4173. Set `PLAYWRIGHT_CHROMIUM_PATH` to use a preinstalled Chromium.
- `playwright/app-shell.spec.js`: identity, no sideways overflow on every destination at six widths, dock and rail, remembered destination and subtab, Today content, capture and edit flows with Undo, Today task add and complete, profile settings, midnight rollover, empty state, auth at 320px and offline use.
- `playwright/offline-saves.spec.js`, `recurring-posting.spec.js` and `budget-months.spec.js`: offline saves and recovery, recurring posting (several devices, missed days, midnight, a changed schedule) and carried-over or emptied budgets. They need `npm run test:emulator` and are skipped otherwise. `playwright/emulator/test.rules` lets everything through because the tests fake the signed-in user; it is never deployed.
- `playwright/spending-forecast.spec.js`: forecast maths (usual days, bills, yearly payments, category, not enough history), the assistant's forecast answer, and the trend sheet's next-month line.
- `playwright/personal-daily-limit.spec.js`: Personal maths (learning, outlier cap, allowance summing to the budget) and the Personal and fallback states in the profile menu, trend sheet and Insights.
- `playwright/task-reminders.spec.js`: the Task reminders setting in preview (on, window, persistence, fit at 320px) and the `?open=tasks` deep link.
- `playwright/tasks-*.spec.js`: new-task ordering, add to Today, day carry-over order, Plan subtab and urgency edges.
- `scripts/check-i18n.mjs`: fails on missing, unused or conflicting Chinese entries.
- `tsconfig.json`: TypeScript config with the `@` alias.
- `vite.config.js`: Vite config, `@` alias and vendor chunk splitting.
- `tailwind.config.js`: token mapping and the replaced type, radius, shadow and breakpoint scales.
- `functions/package.json`, `functions/eslint.config.cjs`: Cloud Functions build, lint and `npm test` (from `functions/`: builds, then runs `node --test test/*.cjs`).
- `functions/test/`: `task-promotion.cjs` (once-a-day promotion, stale and duplicate events, bounded reads), `telegram.cjs` (formatting, failed sends), `calendar.cjs` (recurrence and reminder times), `assistant.cjs` (reply sanitizing, error mapping) and `reminders.cjs` (at-most-once reminders) and `google-calendar.cjs` (event to Google mapping: times, all-day ends, RRULE, EXDATE, reminders). All use stubbed services; no test calls Gemini or Telegram.
- `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`: Firebase configuration.

## External Integrations

### Telegram
- Function exports that send: `sendDueReminders` (every minute) and `scheduledFirestoreBackup` (failure message).
- Secrets:
  - `TELEGRAM_BOT_TOKEN`: bot token from BotFather
  - `TELEGRAM_DAILY_TODO_CHAT_ID`: destination chat id
  - `TELEGRAM_DAILY_TODO_USER_ID`: the single Firebase Auth UID that Telegram, reminders and the assistant serve
- Reminders: `sendDueReminders` queries the owner's `events` and `tasks` where `nextReminderAt` is due (20 per run each), claims each in a transaction by moving `nextReminderAt` forward (or clearing it), then sends. An idle minute costs one read per collection, about 2,880 reads a day.
- Setup: `firebase functions:secrets:set` for each of the three secrets.

### Gemini (assistant)
- `assistant` callable, maximum one instance, owner only, one Gemini request per user request. Recordings are 32 kbps, at most 60 seconds, and are not stored.
- `GEMINI_API_KEY` must come from a Google project **without** billing, so the free tier stops at its limit instead of charging. Set it with `firebase functions:secrets:set GEMINI_API_KEY --project your-project-id`. Every functions deploy needs the secret to exist.
- The default model is `gemini-3.5-flash-lite`; set `GEMINI_MODEL` in `functions/.env` to change it without editing code.

### Task reminder push (Firebase Cloud Messaging)
- `sendDueSoonTaskReminders` runs at the end of the 07:55 job (it is not its own scheduled function); `confirmTaskRemindersOn` is a Firestore create trigger on `users/{userId}/pushDevices/{deviceId}`.
- No secrets. The web client uses Firebase's default web push (VAPID) key, and the Admin SDK sends through the FCM HTTP v1 API with the functions' default service account.
- Messages carry a `notification` payload with the Sophos icon, a per-kind `tag` so a newer reminder replaces the last, and `fcmOptions.link` to `{origin}/dashboard?open=tasks` when the device registered from an `https` origin.

### Google Calendar (publishing)
- One-way: Sophos events are written to a "Sophos" calendar the app creates. Scope `https://www.googleapis.com/auth/calendar.app.created`, so the app sees only calendars it created. Each sync reads the event's current Firestore document and writes it over the Google copy (PUT, or POST when missing), so retries and out-of-order deliveries settle on the latest state. Google event ids are the first 40 hex characters of SHA-256 of the Sophos event id. Writes that change nothing Google shows (such as `nextReminderAt`) are skipped.
- A 401, an `invalid_grant` or a missing Sophos calendar deletes the link and sets the status error; rate limits and 5xx are retried.
- Setup, once, in the Google Cloud console for `your-project-id`: enable the Google Calendar API; set the OAuth consent screen to External and **In production** (in Testing, Google expires the refresh token after 7 days; an unverified app used by its owner only shows a warning once); create a Web OAuth client with redirect URI `https://asia-southeast1-your-project-id.cloudfunctions.net/googleCalendarCallback`; then `firebase functions:secrets:set GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET`.

## Delivery and Deployment
- Hosting output comes from `dist/`.
- Firebase Hosting rewrites all routes to `index.html` for SPA routing.
- Hosting sends `Cache-Control: no-cache` for every path, so browsers and the installed app revalidate `index.html` on each load and pick up a new deploy straight away; the content-hashed files under `/assets/` are cached for a year as immutable (a later header rule overrides the first). Without this, Firebase's default one-hour browser cache kept serving the previous build after a merge.
- Functions are built from `functions/` during Firebase predeploy.
- GitHub Actions under `.github/workflows/` run `checks.yml` (typecheck, lint, i18n, functions lint and tests, and the whole browser suite with the Firestore emulator) on a merge to `main` and on a PR; only when it passes do they build and deploy Hosting (the hosting action). Cloud Functions and `firestore:rules` are deployed manually (`firebase deploy --only functions`, `--only firestore:rules`); deploy them before a Hosting release that depends on them.
- A functions deploy needs `GEMINI_API_KEY`, `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET` set. If Firebase lists deployed functions this code does not define (such as `onTransactionUpdate`, `onGoalUpdate`, `sendDailyTodoTelegramDigest` or a scheduled `sendDueSoonTaskReminders`), delete them: a leftover scheduled function is a fourth, billed Cloud Scheduler job.
- Local browser verification can run with `npm run test:playwright`, which starts or reuses the Vite dev server and targets `/preview/dashboard`. The preview dashboard exposes the same Today, Money (with Goals), Tasks, Calendar, Insights and assistant surfaces as the authenticated shell (the assistant cannot reach Gemini there); writes stay local, so frontend flows can be checked without a Firebase session.
- The production build lazy-loads authentication routes, the assistant and every destination except Today, and keeps Firebase, charts, drag-and-drop, Radix and React in stable vendor chunks.

## Practical Conventions
- Use `npm` commands unless the package-manager strategy is intentionally changed repo-wide.
- Local Node is pinned with Volta to match the Cloud Functions Node 22 runtime.
- Treat `src/components/ui` as the reusable primitive layer and keep feature logic outside it.
- Keep new product docs under `docs/` instead of adding more architecture notes to the root README.
- When changing Firestore paths, update types, frontend accessors, Cloud Functions, and docs together.
- Treat `PRODUCT.md` as the sole canonical long-lived frontend context loaded by design skills.
- Current user-scoped Firestore feature collections are `budgets`, `budgetTemplates`, `goals`, `recurringTransactions`, `notifications`, `tasks`, `taskGroups`, `events` and `pushDevices`.
- `firestore.rules`: a signed-in user can read, create and update only their own `users/{uid}` document and everything under it; everything else is denied to clients.
- Event and reminder queries (`lastDay >=`, `nextReminderAt <=` ordered by `nextReminderAt`) use automatic single-field indexes.

## Generated or Secondary Artifacts
- `.firebase/` contains local Firebase cache artifacts and is not a source-of-truth area.
- `dist/` is a build output and should not drive documentation decisions.
- `functions/lib/` is generated Cloud Functions build output. `functions/` has its own lint script and is excluded from the root one.
- `output/playwright/`, `playwright-report/`, `test-results/`, `blob-report/`, `.playwright/`, and Playwright cache/auth folders are local browser-test artifacts and are gitignored.

## Update Triggers For This Document
Update this file whenever you:

- add or remove top-level folders
- move component ownership between files
- introduce a new Firebase collection or service boundary
- change build, deployment, or CI flow
- move recurring processing, budgeting logic, or aggregation logic between frontend and backend
