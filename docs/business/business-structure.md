# Business Structure

Last reviewed: 2026-12-15

## Product Summary
This repository implements `Sophos`, a personal command center that brings day-to-day spending clarity, month-level budgeting, recurring transactions, goal planning, readable analytics, a lightweight daily-task and long-term-planning workspace, and a personal calendar into one place, with a voice and text assistant across all of them. It is no longer a finance-only tracker: money and personal task/plan management are equal first-class parts of the product. The in-app product label is `Sophos`, Greek for "the wise" (earlier `Companion`, before that `BrokeCompanion`); the repository directory is still named `financial-tracker`.

The product is built for an individual user who wants:

- one place to record income, expenses, savings, and investments
- an at-a-glance answer to "how much can I safely spend today?"
- monthly budget control without losing flexibility
- recurring transaction support for predictable cash flow items
- a lightweight daily task workspace that stays close to the finance workflow
- long-term task plans with branches, subtasks, and dated milestones without turning daily work into project-management clutter

## Core User Jobs
- Capture a transaction quickly with the correct category and date.
- Review recent activity for the current month.
- Set monthly spending limits by category.
- Reuse budget templates instead of rebuilding the same budget every month.
- Understand current-month, annual, and user-selected period performance through charts and filtered history.
- Receive passive alerts when something needs attention, without turning daily budget guidance into notification noise.
- Keep a short daily task list tied to what matters right now.
- Keep appointments and timed reminders in the same place as tasks and money.
- Say or type a change or question instead of navigating to it.

## Business Capabilities
| Capability | User value | Current implementation |
| --- | --- | --- |
| Authentication | Secure personal workspace | Email/password sign-in and sign-up with Firebase Authentication, a "keep me signed in" choice, and password reset by email |
| Monthly ledger | Track financial activity | Transactions grouped by `YYYY-MM` month documents; Money › Ledger lists the month by day with search and type filters |
| Manual budgeting | Category-based control | `budgets` collection; Money › Budget (the default Money view) shows per-category progress and a goal-linked plan hint |
| Budget templates | Faster setup | Save this month as a template, apply one, or delete one from the Budget overflow menu |
| Daily spending guidance | Spend safely day by day | Safe-to-spend hero on `Today` (`TodayView.tsx`), with a Dynamic, Fixed or Personal daily limit chosen in the profile menu |
| Assistant | Act and ask by voice or text | The add button (centre of the phone dock, "New entry" in the desktop rail) offers Add manually or Voice assistant; Voice assistant opens a sheet that records at once; Gemini turns the request into proposed changes or a question, and the app saves or answers it (`VoiceAssistant.tsx`) |
| Quick capture | Log money or a task by hand | "Add manually" in the assistant sheet opens one capture sheet, also used to edit transactions (`CaptureSheet.tsx`) |
| Offline use | Use the whole app without a connection | Every change (money, budgets, recurring rules, goals, tasks, groups, plans, events, notifications) applies on the device at once and syncs when the connection returns; new money entries and tasks also keep a receipt; a header icon shows offline, syncing or failed with Retry |
| Recurring transactions | Reduce manual entry | User-defined recurring rules stored in Firestore |
| Goal planning | Plan toward one future amount | Money › Goals, backed by one primary goal document and current/past ledger activity, with an "Add contribution" action |
| Calendar | Plan appointments without a second app | `Calendar` destination with Month, Week, Day and Agenda views, repeating events, drag to move or resize, search, reminders and `.ics` import; today's events also show on Today |
| Timed reminders | Be told at the right moment | Telegram messages at event and task reminder times, for the configured owner (`TELEGRAM_DAILY_TODO_USER_ID`) |
| Notifications | Exception-based attention layer | `notifications` subcollection surfaced in dashboard; daily budget target nudges are hidden and no longer generated |
| Task workspace | Daily planning and follow-through | Global `Tasks` destination with `Today`, `All`, `Plan` and `Completed` subtabs; due-soon tasks are auto-promoted into Today at most once a day; devices that turn on Task reminders get a 07:55 push for tasks due soon or overdue |
| Analytics | Reflection and trend analysis | Insights (`Stats.tsx` + `src/components/insights/`) with its own Month / Year / Custom control: a plain-language period summary, Income / Spent / Saved, category bars, a cumulative spending pace line and a filterable transaction list |
| Language switching | Use the app in English or Simplified Chinese | Keyed string lookup (`src/lib/i18n.tsx` + `src/locales/zh-CN`), switched from the profile menu or the sign-in screen and persisted in local storage |
| Profile and settings | Account identity, long-term totals and app settings | Avatar menu (`ProfileMenu.tsx`): identity and member-since, all-time spent / saved / net from `users/{uid}`, then Theme, Language, Daily limit mode (Dynamic, Fixed or Personal), Task reminders for this device (Off / On and a due-soon window) and Sign out |

## Primary Domain Entities
| Entity | Storage path | Purpose |
| --- | --- | --- |
| User profile | `users/{uid}` | Identity, lifetime totals, creation metadata; a signed-in user can create only their own |
| Monthly transactions | `users/{uid}/transactions/{YYYY-MM}` | Array-based ledger for a specific month |
| Budget entry | `users/{uid}/budgets/{YYYY-MM_categoryKey}` | Category amount assigned to a month |
| Budget template | `users/{uid}/budgetTemplates/{templateId}` | Reusable category budget bundle |
| Recurring transaction | `users/{uid}/recurringTransactions/{recurringId}` | Repeated posting rule |
| Goal | `users/{uid}/goals/primary` | Single target-based savings objective with optional deadline, expected return, and investment allocation settings |
| Notification | `users/{uid}/notifications/{notificationId}` | Actionable alerts, system messages, and legacy notification records |
| Task | `users/{uid}/tasks/{taskId}` | Global task item with backlog, today, completion, repeat, due date and optional reminder time (`dueTime`, `nextReminderAt`), optional plan-tree fields, and a once-per-day auto-promotion marker |
| Task group | `users/{uid}/taskGroups/{groupId}` | User-defined task categorization and filter token |
| Calendar event | `users/{uid}/events/{eventId}` | One event or one whole repeating series, with its exceptions and next reminder time |
| Google Calendar status | `users/{uid}/integrations/googleCalendar` | Whether events are published to Google, and the last connection problem to show; written by Cloud Functions, only read by the app |
| Google Calendar link | `googleCalendarLinks/{uid}` | Server-only Google refresh token and the id of the Sophos calendar in Google; never readable by the app |
| Push device | `users/{uid}/pushDevices/{deviceId}` | One device that turned on Task reminders: its push token, due-soon window, app language, site origin and last reminder date |

## Key Business Rules

### Transactions
- Transactions are stored inside a monthly document keyed by `YYYY-MM`.
- Each transaction has `amount`, `description`, `category`, `type`, and `date`.
- Supported types are `Expense`, `Income`, `Investment`, and `Savings`.
- Moving a transaction across months rewrites data between month documents.
- New and edited transaction dates use the browser's local calendar day rather than a UTC-derived date, so entries made just after local midnight stay in the correct day and month.
- New entry ids are a random UUID with a trailing millisecond timestamp; the timestamp orders same-day entries.

### Offline use
- Firestore keeps a persistent, multi-tab cache on the device and sends queued writes when the connection returns. Every save, edit, delete and Undo applies to that cache and finishes at once: sheets close and Undo toasts appear offline as online. Nothing waits for the server, and nothing uses a server transaction, which cannot run offline.
- If the server later refuses a queued change, Firestore undoes it on the device and a toast says so: "A change could not be saved and was undone. Check it and try again."
- Needs a connection by nature: signing in or up, the assistant (Gemini), turning reminders on (it says so at once when offline), and recurring posting (below). Reading history works from whatever months are on the device; Insights notes when some months are not saved there yet.
- Money entries from the capture sheet, Undo restores and the assistant, and tasks the assistant adds, also leave a browser receipt (`sophos-pending-save:{uid}:{id}`) until Firestore confirms them. The sheet closes once the device's cache holds the entry, without waiting for the server. The receipt covers a refresh before the write reaches the cache and keeps a rejected entry.
- Recovery and Retry reuse the original id and check the server first, so nothing is created twice. Deleting the entry or moving it to another month cancels its receipt. Other open tabs show the pending entry but leave recovery to the tab that created it.
- A header icon appears only while offline, while entries wait to sync, or when sync failed. Its popover explains the state; failed entries keep their description or title with a `Retry sync` button. Receipts are only for the signed-in owner and are not a cross-device backup.
- Sync runs while the app is open; there is no background job. Cached data and receipts stay in browser storage after sign-out, and clearing browser storage can lose unsynced entries. Other writes are queued by the Firestore cache without a receipt. Recurring posting waits until the server has confirmed the rules, so it needs a connection.

### Categories
- Categories are type-dependent.
- Expense categories currently include `Food`, `Transport`, `Shopping`, `Bills`, `Entertainment`, `Health`, and `Miscellaneous`.
- Income (`Salary`, `Freelance`, `Gifts`, `Investment Return`, `Others`), investment (`Stocks`, `Bonds`, `Crypto`, `Real Estate`, `Others`) and savings (`Emergency Fund`, `Retirement`, `Vacation`, `Others`) each have their own category sets, defined in `src/lib/categories.tsx` with each category's icon and colour. The assistant reads a copy in `functions/src/shared/assistant.ts`; change both together.
- The capture sheet orders categories by how often this device has used them (stored locally), so frequent categories sit first.

### Budgets
- Budgets are month-specific.
- A month should only have one budget entry per category.
- New monthly budget writes use a deterministic document id based on month and normalized category, so the same category/month pair resolves to one Firestore document.
- When Budgeting loads older duplicate entries for the viewed month, it consolidates them into the canonical month/category document by summing the duplicate amounts and deleting the superseded duplicate documents.
- The Budgeting UI prevents adding or editing a monthly budget into a category that already exists for that month.
- If the current month has no manual budgets, the dashboard falls back to the previous month's budget documents. A month whose last budget the user removed stays empty instead: an entry with an empty category and amount 0 (`{YYYY-MM}_`) marks it, and every reader leaves that entry out.
- When a month shows budgets carried over from last month, Budget says so in a banner. Changing, adding or removing any amount copies the whole carried budget into the viewed month with that change applied, so no carried category is lost.
- Budget rows are sorted over budget first, then by share used. Tapping a row edits its amount or removes it; removing deletes at once and offers Undo.
- "Add category budget" offers only expense categories that do not have a budget yet this month.
- Templates live in the Budget overflow menu: Apply (replaces this month's budgets, with Undo), Save as template (stores the current month's budgets under a name) and Delete (with Undo).
- Applying a template creates a monthly copy of the template entries. Editing the copied month budget does not edit the saved template.
- A template should only contain one entry per category. Applying older duplicate template data consolidates duplicate categories into one monthly entry.
- Budget opens with one strip: Budgeted, Spent and Left (negative when over).
- Savings budget categories (`Emergency Fund`, `Retirement`, `Vacation`, `Goals`) appear in a separate "Set aside" section, measured against Savings and Investment entries in the same category.
- Savings-oriented categories should not count toward spending-budget totals.
- Budget reads the active primary goal and, when current-month income exists and the result is above zero, shows the recommended spending budget as a "Goal plan" hint under Budgeted.
- The goal-linked recommendation is advisory and client-side. It does not write budget documents automatically.
- The recommended spending budget is recorded income minus the required monthly goal contribution, floored at zero, then compared with the current category-budget total.

### Daily Spending Guidance
- Today's hero is driven by the spending budgets available to the dashboard (all budget rows except the savings categories `Emergency Fund`, `Retirement`, `Vacation` and `Goals`).
- Today, Money, and Tasks consume one shared local-day key that rolls over at local midnight and refreshes when the app regains focus. An untouched "Today" date in an open capture sheet advances with it without clearing what the user typed.
- Today consumes the dashboard's live transaction and task state instead of keeping separate copies, so a newly saved transaction or task appears there immediately. Same-day transactions use their timestamp-based ids as a newest-first tie-breaker because their stored calendar dates share midnight timestamps.
- Only Money can browse other months. Opening any other destination returns the ledger subscription to the current local month.
- The daily limit has three modes, chosen under Daily limit in the profile menu and remembered on the device (default Dynamic):
  - Dynamic: the day's allowance is the budget remaining at the start of the day divided by the days left in the month (including today); spending during the day only reduces "safe to spend today", and tomorrow recalculates from the new remainder.
  - Fixed: the monthly spending budget divided evenly across the days of the month.
  - Personal: like Dynamic, the budget remaining at the start of the day is shared over the days left, but each day gets a share in proportion to how much the user usually spends on that weekday, so a habitual weekend spender gets a larger Saturday allowance and smaller weekday ones. Spending the whole allowance each day still lands exactly on the budget at month end.
- Personal learns from the user's own expenses in the current month (before today) and the three months before it (`src/lib/spendingProfile.ts`):
  - Every day from the first logged expense in that window up to yesterday counts, including days with nothing spent.
  - Entries posted by recurring rules are left out: they are bills, not habits.
  - A day above three times the median spending day of its group (weekdays or weekends) is capped there, so a one-off such as a large purchase does not reshape the week.
  - Each weekday's usual spend is its own average pulled toward its group average (weekday or Saturday/Sunday weekend) while samples are few. No weekday's share falls below a fifth of an average day.
  - Personal needs 28 days of history with at least 10 spending days. Until then it uses Dynamic, and the profile menu, the trend sheet and Insights say so (with the days counted so far while under 28).
  - The month runway marker follows the same rhythm under Personal: it shows how much of the budget should be used by tonight rather than the share of days passed.
- "Safe to spend today" is the allowance minus today's spending and can go negative. The hero also shows today's spending, days left, a seven-day spending sparkline with the allowance as a line, and the month runway (spent of budget, a marker for how far through the month we are, and the amount left or over).
- Tapping the seven-day bars opens the spending trend sheet for the current month. It leads with where the month ends up: the spending forecast ("Forecast by {last day}"), or the month-end pace at the average so far ("At this pace by {last day}") while there is not enough history to forecast, as a large figure with how far under or over the budget that is. Below it: one bar showing spent and the expected rest of the month against the budget (the budget marked when the month would go over); the average a day, days left and, when any are still due, the amount in upcoming payments (recurring bills and yearly payments); and next month's forecast with the upcoming payments it includes. Then the last seven days (the same days as the hero, including days from last month early in a month) as bars with the daily limit as a line and, under each day, its weekday, what was spent (in the negative colour when over that day's limit) and, under Personal, that day's limit, then cumulative spending against the even budget pace (or on its own without a budget), and a button to Insights.
- The spending forecast (`src/lib/spendingForecast.ts`) is one calculation for this month and next, used by the trend sheet, Insights and the assistant, whatever the daily-limit mode. It needs the same history as Personal (28 days with at least 10 spending days); without it there is no forecast. It adds up:
  - spent so far this month (nothing for next month);
  - everyday spending: the rest of a usual day today (if today's non-recurring spending is still below it) and the usual spend for each remaining day, from the same weekly rhythm as Personal;
  - recurring expense rules due on the remaining days, at their exact amounts (today's only if not yet posted);
  - yearly payments: expenses from the same month one or two years ago that are at least three times an average usual day and whose description has not appeared in the recent months or as a recurring rule (insurance, road tax, annual subscriptions). The most recent amount counts, on the same day of the month. If that day has already passed this month without it, it is treated as a one-off and left out.
  Last year's total for the month is shown as a reference by the assistant but does not change the forecast. The dotted forecast line on the trend sheet's chart and on Insights continues from the end of the spent line to month end and steps up on the days payments fall.
- With Personal on and ready, the budget pace line follows the usual weekly rhythm, and a note states the learned weekend-day and weekday averages and how many days they come from.
- With Personal on, ready and a budget set, each day has its own limit: the allowance Today gave that morning (that day's remainder shared by the rhythm). The daily-limit line on the hero's seven-day bars and on the trend sheet's "Last 7 days" chart steps from day to day instead of staying flat, and the legend reads "Daily limit by day" with today's amount.
- Without a spending budget, the hero shows "Spent today" and, when history exists, the usual spend for this weekday (average of past same-weekday days with spending over the current and previous three months), plus a shortcut to set a budget. There is no automatic budget.
- Spending categories at 80% or more of their budget appear under "Budgets to watch" on Today, fullest first; tapping one opens Money › Budget.
- Daily spending targets stay on the dashboard instead of being pushed as scheduled notifications.

### Recurring Transactions
- Users can define recurring transactions with daily, weekly, monthly, or yearly cadence.
- Recurring rules are stored in Firestore, but actual transaction posting is currently triggered from dashboard runtime logic, not a backend scheduler.
- Each time the app is open online, and again when the day changes, every rule posts each due day from the day after `lastAdded` through today, dated on the day it was due. Entries for earlier days are announced in a toast ("Missed recurring entries added: {count}"). A new rule never posts days before it was made: it gets `lastAdded` set to the day before when the app first sees it. Changing a rule's schedule starts it from today, so the new schedule does not post past days.
- Posting runs only once the server has confirmed the rules, and writes the ledger entries and `lastAdded` (the latest day posted) together in one queued batch. The entry id `recurring-{ruleId}-{day's midnight epoch ms}` is the same on every device, so tabs or devices posting the same day at once merge into one entry, and a device whose cache predates another device's posting (which the user may since have deleted) does not post it again. Offline, posting waits until the open app reconnects.
- Money › Recurring lists rules by their next run date, each with its schedule in words and the next date. Adding and editing use one sheet; deleting is immediate with Undo, which recreates the rule under the same document id.
- Editing a rule removes the day, weekday or month fields the new frequency no longer uses.
- Weekly rules pick the weekday from a seven-day row; monthly and yearly rules pick the day from a 1–31 grid. A day after the 28th skips months that do not have it.

### Goals
- The active planner assumes one primary goal per user, stored at `users/{uid}/goals/primary`.
- Goal documents have `name`, `targetAmount`, `currentAmount`, and `isManuallySet`.
- Goal planning fields can also include `targetDate` as `YYYY-MM`, `expectedAnnualReturn` as an annual percentage, and `investmentAllocationPercent` as the percentage of each goal contribution routed to stocks.
- Completing a goal marks it as manually set and fills `currentAmount` to `targetAmount`.
- Goals are updated only by the app; no Cloud Function allocates savings to them or rewrites goal documents.
- The goal form starts money/planning number inputs at `0` and lets users clear them while editing.
- Goals is the fourth Money subtab (Budget, Ledger, Recurring, Goals).
- The Goals view leads with a progress ring, the saved amount against the target, and one pace sentence (on track, behind with the monthly amount future months would need, or reached). One strip shows saved this month, monthly needed (with the stock share) and months left, followed by a twelve-month cumulative chart against the needed pace.
- "Add contribution" adds the amount to the goal's stored `currentAmount` and sets `isManuallySet: true`; Undo writes back the previous amount. It does not create a transaction.
- Goal settings (name, target, saved so far, deadline month, yearly return, share in stocks) open in a sheet.
- Saving the goal plan writes `isManuallySet: true` so the user-entered current balance remains the planning baseline.
- When Goals loads, legacy multi-goal documents are migrated into `goals/primary` by the app; extra goal documents are deleted after the primary plan is created.
- Goal advice is calculated client-side from saved goal settings, current month transactions, and the last twelve months of ledger activity.
- Budgeting reuses the same client-side goal contribution math to recommend a monthly spending budget from the active goal and recorded current-month income.
- The interactive pacing chart treats monthly income left after expenses as the available goal contribution, including negative free-cash months when expenses exceed income.
- Free cash is split into cash savings and stock allocation using the saved investment-allocation setting; current-month shortfalls feed the next-month required contribution estimate.

### Notifications
- Notifications are stored as documents rather than ephemeral UI state.
- The dashboard keeps a live subscription to the user's notifications collection, so unread count now updates even before the popover is opened.
- The dashboard filters out legacy `daily-limit` notification documents so old daily budget nudges do not keep appearing in the bell.
- Unread count drives the header badge.
- Opening the bell shows the notifications list ordered by newest first.
- Tapping an unread notification marks it read; "Mark all read" clears every unread one in one action.
- Notifications should be event-driven and exception-driven, not a daily budget check-in.
- Appropriate notification classes are:
  - budget risk, such as a category nearing or exceeding its monthly limit, missing budget setup at the start of a new month, or a plan becoming invalid after a large transaction
  - recurring transaction attention, such as a due-soon rule, a failed or skipped materialization, or a recurring amount that may need review
  - goal pacing changes, such as falling behind the required monthly contribution, recovering pace after income, or a future contribution target changing materially
  - task deadlines when a finance-adjacent task is due soon or overdue
  - account, sync, security, or backend automation issues that affect trust in the ledger
- Budget notifications should only be created on threshold crossings or meaningful state changes. They should not repeat the daily safe-spending number already shown on Today.

### Insights
- Insights has its own period control: Month, Year or Custom (remembered on the device). Month and Year step back and forth but not past the current month or year; Custom takes a start and end date and rejects an end before the start.
- It reads the month documents covering the period and the period before it. A failed load shows an inline error with Try again.
- The summary sentence states what was spent, compares it with the previous period (a month or year still in progress is compared with the previous period up to the same day; a custom range with the same number of days just before it) and names the biggest category.
- The strip shows Income, Spent and Saved (savings plus investment, with its share of income).
- "Where it went" lists each expense category with a bar in its colour, the amount and its share. Tapping a category filters the transaction list to it.
- "Spending pace" plots cumulative spending (daily for a month or custom range, monthly for a year) against an even pace line. For a month the pace comes from that month's spending budget (or last month's carried budget); otherwise from the previous period's total spending. With neither, only the spending line is shown.
- The current month's Month view adds the dotted month-end forecast (the same figure as the trend sheet) when there is enough history. With the Personal daily limit on and ready, a Month view's pace line follows the usual weekly rhythm and the learned-rhythm note sits under the chart. While Personal is still learning, the Month view keeps the even pace and the note says Dynamic is used. Year and Custom views are unchanged.
- The transaction list is read-only here, with search, type chips (All, Spending, Income, Saving) and the category filter, 30 rows at a time.

### Authentication
- Sign-in and sign-up are real forms with inline field errors, a show/hide password button and plain-language messages for Firebase errors.
- "Keep me signed in on this device" chooses persistent or session-only Firebase persistence.
- "Forgot password?" sends a Firebase password reset email and always reports success, so it never reveals whether an account exists.
- Sign-up asks for name, email and password (at least 6 characters), writes the Firebase profile name and the `users/{uid}` document, then opens the dashboard.
- Both screens offer the EN / 中文 switch.

### Tasks
- Tasks are global and do not change with the dashboard month switcher.
- `Today` holds tasks added by hand from the backlog or the task composer, plus incomplete tasks that are overdue or due today or within the next three local days, which join by themselves.
- When the local day changes, incomplete tasks in `Today` that are not due soon return to the top of `All`, in the order they had in `Today`; those due soon or overdue stay in Today.
- `All` (formerly All Tasks) is the live backlog of incomplete tasks not currently assigned to `Today`.
- The Tasks subtabs are Today, All, Plan and Completed, each label carrying its count. The last subtab is remembered on the device.
- The composer on Today and All is one field: type a title and press Enter. Chips under it set Today placement (on by default in the Today subtab, off in All), the due date (No date, Today, Tomorrow or a picked date) and the group (when groups exist). Adding into the other list confirms with a toast.
- Newly added backlog tasks go to the top of `All`; tasks added to Today go to the end of `Today` without passing through the backlog. Today's Focus list and the capture sheet's Task mode use the same rule.
- `Completed` shows only the current completed state, grouped by completion day, not a permanent archive. Restoring a task (unchecking it or Restore in its menu) reopens it with Undo.
- Tasks can optionally have one note, one due date, one group, and one repeat rule. Repeat and note are set in the task's edit sheet, which opens by tapping the row.
- Repeat is anchored to a due date. Choosing a repeat without a due date sets the due date to today; clearing the due date clears the repeat.
- Repeat cadence is fixed to the due-date schedule and currently supports daily, weekly, monthly, and yearly.
- Completing a repeating task calculates the next future due date on that fixed schedule, even if the task was completed after the original due date. Completed repeating tasks show their next due date.
- Completing a task is one tap on its check and offers Undo. Deleting is immediate with Undo, which recreates the same documents (for a plan item, everything under it too).
- Task groups are user-defined. All can be filtered by group with chips (remembered on the device). Groups are created, renamed, recoloured and deleted in a Groups sheet; deleting a group that still has tasks asks first and moves its tasks to No group, deleting an empty group offers Undo. Stored group colour values are unchanged and are drawn from the design tokens.
- Task order in `Today` and `All` is changed by dragging the grip handle; each row's menu also offers Move up and Move down, Add to Today or Remove from Today, Edit and Delete.
- Rows show one title line and one meta line (due label, plan path, group, repeat). Due urgency shows as a left edge and a soft wash: overdue in the negative colour, due today or tomorrow in the caution colour, a lighter caution wash for 2–7 days and a faint one for 8–14 days; later dates and completed tasks stay neutral.
- `Plan` is a long-term task-planning subtab inside the global Tasks workspace. It is separate from the financial Goals view in Money and does not change goal calculations.
- Plan hides the regular task composer. Each plan is a card with its progress ("X of Y done", target date and a bar) and a vertical rail of branches, steps and milestones. The next step (earliest-dated open step, otherwise the first open one) is marked "Next" and shown on the collapsed card. Adding, editing, moving and deleting plan items go through each item's menu and a sheet; children inherit their parent's group unless changed; milestones require a date. "New plan" sits after the list.
- Plan nodes are stored in the same `tasks` collection with optional fields: `planNodeType`, `planId`, `parentTaskId`, `planDepth`, `planOrder`, and `startDate`.
- Missing plan fields mean the task is a regular Today / All / Completed item, so existing tasks do not need a Firestore migration.
- Plan node types are `plan`, `branch`, `task`, and `milestone`. V1 supports three levels: root plan, child branch or item, and child task or milestone.
- Milestones are dated plan nodes. Leaf plan tasks are called steps in the interface.
- Plan progress is derived from completed descendant tasks and milestones. Completing a root plan or branch does not automatically complete descendants.
- Plan nodes stay in the Plan subtab by default. A leaf plan step can be added to `Today` from its menu, where it shows its plan path; if it is not completed by the local day change and is not due soon, it returns to Plan instead of entering `All`.
- Incomplete regular tasks and leaf plan tasks with a due date no more than three local days away are auto-promoted into `Today`; plan roots, branches, and milestones are not auto-promoted into the Today task list.
- Due-soon promotion runs in the open app, on any destination, as soon as the day changes or a task becomes due soon, including a repeating task that reopens. While the app is closed the backend does the same when a task is created or its status, title, due date or plan node type changes, and in the 07:55 Asia/Kuala_Lumpur sweep. Both follow `shouldJoinToday` and record `autoTodayPromotedForDate`, so a task is promoted at most once a day. Removing a task from Today records it too, so the task stays out for the rest of that day.
- The app tidies the day only from a task list the server has confirmed that day (or the device's copy while offline), so a device waking with yesterday's list does not undo newer changes.
- A task with a due date may carry a reminder time (`dueTime`, `HH:mm` in Kuala Lumpur time), set by voice or in the Edit task sheet's Reminder time field (setting one without a due date sets the due date to today; clearing the due date clears the time). The Calendar shows it beside the task. See Timed reminders below.

### Task reminders (push notifications)
- Task reminders are web push notifications for tasks that are due soon, turned on per device from Task reminders in the profile menu. Turning them on asks for notification permission and registers the device in `users/{uid}/pushDevices/{deviceId}`; turning them off deletes that document.
- Each device picks how far ahead "due soon" looks: Today (due today), 1 day (today or tomorrow, the default), 3 days or 1 week. Overdue tasks are always included.
- At 07:55 Asia/Kuala_Lumpur, after due-soon tasks move into Today, the backend sends each registered device one notification. It covers incomplete regular tasks, plan steps and milestones with a due date inside that device's window (plan roots and branches are left out), most urgent first. One task shows its title with "Due today", "Due tomorrow", "Due in N days" or "N days overdue"; several show "N tasks due soon" with up to four "title · when" lines and "+N more". Nothing is sent on a day with no matching tasks, and a device gets at most one reminder per local date (`lastReminderSentForDate`).
- Reminder text follows the language the app was in on that device. Tapping a reminder opens the app on Tasks (`/dashboard?open=tasks`). If the app is open in the foreground, the reminder shows as a toast instead.
- When a device first turns reminders on, the backend sends a "Task reminders are on" push so the person can see delivery works.
- The app refreshes the device's push token, window and language on every visit, and drops the registration if notification permission was revoked. The backend deletes devices whose token is no longer valid.
- In Android Chrome web push works in the browser tab without installing. On iPhone and iPad, web push only works from the Home Screen app (iOS 16.4 or later). In a Safari tab the setting explains how to add Sophos to the Home Screen instead of offering the toggle. Browsers without web push say they cannot show notifications; blocked permission says how to allow it.
- Push reminders are separate from the in-app notification bell and from Telegram; they do not create notification documents.

### Calendar
- Events are all-day or timed. Dates and times are stored as Kuala Lumpur wall-clock text (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`), so they do not move when the device changes timezone; the Calendar says so when the device is in another timezone.
- An event has a title, start, end, colour, and optional place, note, repeat rule and one reminder. Events may cross midnight or span days.
- Repeats are daily, weekly (on chosen weekdays), monthly or yearly, every N periods, with an optional last date. Monthly and yearly repeats follow either the date or the weekday position, such as the second Tuesday. A month without that date is skipped.
- Changing, moving or deleting a repeating event asks for `This event`, `This and following events` or `All events`. A single change becomes its own event and an exception in the series; a "following" change ends the old series the day before and starts a new one.
- Dragging moves an event in Month, Week and Day and resizes it in Week and Day, snapping to 15 minutes. The event form does the same without dragging.
- Search and import live in the ⋯ menu. Import takes one or more `.ics` files or the `.zip` that Google Calendar's export downloads (one `.ics` per calendar); each calendar's events get their own colour. Importing again updates the events instead of duplicating them. Repeat patterns Sophos cannot express are added once and counted in the result message.
- Incomplete tasks with a due date appear in the calendar as dashed items (with their reminder time when set). They stay tasks, open Tasks when tapped and are not copied into events.
- Today lists the day's events above Focus and shows nothing when there are none.
- The ⋯ menu's `Publish to Google Calendar` connects a Google account once. Sophos then keeps a calendar named "Sophos" in that account up to date: every event, existing and future, is copied there, and each add, edit, move or delete in Sophos is copied within seconds. Sophos stays the only place to edit: a change made to that calendar in Google is overwritten the next time the event changes in Sophos. Nothing flows from Google into Sophos except by import.
- Copies keep title, note, place, times (in Kuala Lumpur time), repeat rule, skipped occurrences and the reminder as a Google pop-up. An all-day reminder Sophos gives on the day (its 09:00 reminder minus less than 9 hours) has no Google equivalent and is left off; Google counts all-day reminders from midnight. Colours are not copied. Sophos's own reminders still arrive, so a reminded event alerts from both.
- If Google access is revoked or the Sophos calendar is deleted in Google, publishing stops and the Calendar shows a banner asking to connect again; connecting again recreates the calendar and copies every event. `Stop publishing to Google Calendar` asks first, then removes the Sophos calendar from Google and revokes access; events in Sophos are untouched.
- Sophos has no invitations, guests, shared calendars or separate calendars to switch on and off.

### Timed reminders
- An event reminder is sent a chosen time before it starts, or at 09:00 for all-day events. Repeating events remind for every occurrence. The app sets the event's `nextReminderAt` on save.
- A task with a due date and a reminder time is announced at that time on its due date. The task trigger keeps `nextReminderAt` in step with `dueDate` and `dueTime` whichever screen changed them. Completing a task cancels its reminder; a repeating task reminds again on its next due date.
- Reminders are checked every minute and delivered by Telegram to the configured owner. Each is claimed before sending, so a failed delivery is logged rather than repeated. After an interruption an overdue reminder is sent when the check resumes.

### Assistant
- Voice assistant (from the add menu) opens the assistant and starts recording at once, for at most 60 seconds; tapping again stops it. `Type instead` cancels the recording and takes the same request as text. Closing the sheet before a recording is sent discards it. English, Chinese, Malay and mixed requests are accepted.
- `Add manually` in the sheet opens the manual capture sheet instead.
- One request can hold several changes: add or change a transaction; add, change or complete a task; add or change an event; or delete any of these.
- Nothing is saved until the user reviews the proposed changes and taps `Save` or `Save all`. Each change is one line that opens for correction and can be discarded. A change with a missing detail opens by itself. One that fails stays open with its reason while the others are saved. When everything is saved, the sheet closes.
- Changes are saved in order, each seeing the result of the one before. Changes go through the same save helpers as the forms.
- A change shows only details its record can store. Tasks repeat every day, week, month or year; a to-do with any other repeat is proposed as a calendar event instead. A task's place is kept in its note. Setting a task reminder time without a date sets the due date to today.
- Changes to existing records are matched in the app by title, helped by a named day and, for deletions, the amount. The best match is preselected and the others can be chosen. Naming a day picks that occurrence of a repeating event, and a change to one occurrence defaults to `This event`. Plans, branches and milestones cannot be changed by the assistant.
- Questions cover transactions, this month's budget, tasks and the calendar, as a total, count, average, largest or list, optionally by category, month or day. "How much" means expenses unless another type is asked for.
- A spending forecast question covers this month or next, optionally for one category, and answers with the same forecast as the trend sheet: the total, then spent so far (this month), everyday spending, each recurring bill and yearly payment with its day, the month's budget (that month's, or the month before when none is set) with whether the forecast is over it, and the same month last year. Other months get "Only this month and next month can be forecast."; too little history gets "Not enough spending history to forecast yet." Gemini only describes the question; the app computes the answer from stored records and shows the subject, filters and dates it used.
- Anything no action or question does exactly (other forecasts or predictions, advice, explanations, other calculations, settings, other apps) is refused: the sheet says "I can't do this yet" and quotes that part of the request, instead of answering a question that only resembles it. Supported parts of the same request still become proposals.
- Only the recording or typed text, today's date and time and the fixed category list are sent to Google. No records are sent. The free Gemini tier lets Google use submitted content to improve its products, so requests should not contain secrets.
- The assistant serves only the configured owner. It needs a connection and reports the free limit, an offline device and a blocked or missing microphone separately.

## Main User Flows

### 1. Monthly spending loop
1. User signs in and lands on the destination they used last (Today by default).
2. Dashboard loads current-month transactions, budgets, notifications, tasks, events and profile data.
3. The user taps the add button (phone dock centre, or New entry in the desktop rail). Add manually opens the capture sheet on the type used last with the amount focused. Voice assistant opens the assistant: they say the purchase, then review and save the proposed entry.
4. In the capture sheet they type the amount and a description (required), keep or change the date chip, and tap a category. That tap saves; a toast confirms "Saved {amount} · {category}". Offline, the entry waits on the device and the header icon shows it syncing.
5. Tapping any transaction on Today, in the Ledger or elsewhere opens the same sheet to edit it; Delete removes it at once with Undo.
6. Today's safe-to-spend figure, budgets and Insights react to the updated data straight away.

### 2. Budget planning loop
1. User opens Money, which opens on Budget, and picks the month in the header switcher.
2. They add category budgets, tap a row to change or remove it, or apply a saved template from the overflow menu.
3. Applying a template creates a monthly copy that can be adjusted without changing the saved template; the current month can also be saved as a new template.
4. Each category appears once, with a progress bar coloured by state (under 80% green, 80–100% amber, over red) and the amount left or over.
5. Today's daily limit and "Budgets to watch" use the same budgets.

### 3. Goal planning loop
1. User opens Money › Goals (or sets a goal from its empty state).
2. They see the progress ring, saved amount against the target and one pace sentence, then the strip with saved this month, monthly needed and months left.
3. "Add contribution" records money moved toward the goal; Undo reverses it.
4. Goal settings open in a sheet to change the name, target, saved so far, deadline month, yearly return or share in stocks.
5. The planner calculates the required monthly contribution, cash and stock split and the effect of this month's shortfall on future months, and charts the last twelve months of cumulative saving against the needed pace.

### 4. Recurring cash flow loop
1. User defines a recurring rule.
2. When the dashboard runs on a due date, the rule posts a matching transaction.
3. The new transaction participates in budgets, stats, lifetime totals and the goal planner's pace.

### 5. Daily task loop
1. User adds a task from Today's Focus field, the capture sheet's Task mode, the Tasks composer or the assistant.
2. In the composer they can set Today placement, due date and group with chips; repeat and note are added later in the edit sheet.
3. Tasks reach `Today` when added there, when moved from All, or by themselves when they are overdue or due within three local days.
4. Completing a one-off task (one tap, with Undo) moves it into `Completed`.
5. Completing a repeating task keeps it completed until the next scheduled due date reopens it in `Today`.
6. If a task stays incomplete in `Today`, it returns to the top of All on the next local day, unless it is due soon or overdue.
7. At 07:55 Asia/Kuala_Lumpur, the backend does the same promotion for people who have not opened the app yet.
8. Right after the 07:55 promotion, every device with Task reminders on gets one push notification listing its due-soon and overdue tasks; tapping it opens Tasks.
9. A task with a reminder time is announced on Telegram at that time on its due date.

### 6. Long-term task planning loop
1. User opens `Tasks` and selects the `Plan` subtab.
2. They tap New plan after the existing plans, name the outcome and optionally set dates, group and note.
3. From each item's menu they add branches, steps and milestones up to the three-level depth limit. New children inherit the parent group unless changed.
4. Each plan card shows completion progress, the target date and the next step.
5. When a step becomes actionable, the user adds it to `Today`; completing it updates the plan without moving the whole plan into the daily backlog.

### 7. Calendar loop
1. User opens `Calendar` (dock, rail or the Android "Calendar" shortcut) and picks Month, Week, Day or Agenda.
2. They add an event with New event or by voice, set a repeat and a reminder, and drag to move or resize it.
3. Today lists the day's events; reminders arrive on Telegram at their time.

## Business Outcomes The UI Should Reinforce
- Immediate clarity on today's safe spending level
- Confidence in monthly plan adherence
- Low-friction transaction capture
- Fast understanding of where money went
- A lightweight bridge from awareness to action through a focused task list

## Known Product Nuances
- Branding is intentionally split: the in-app product label is `Sophos` while the repository directory remains `financial-tracker`. The language preference persists under the `sophos-language` local-storage key; other device preferences (last destination and subtabs, capture type, filters, daily-limit mode, category use) persist under `sophos:`-prefixed keys, and pending-save receipts under `sophos-pending-save:`.
- Recurring automation runs from the client, so entries appear only once the app is opened online; days in between are then caught up.
- The language switch is a client-side presentation preference. App copy, placeholders and accessibility labels are looked up by key; stored category values are translated for display only, and user-entered text such as descriptions and task titles is never translated.
- Notifications currently depend on stored documents and the dashboard subscription. Future notification generators should follow the exception-based policy above rather than recreating daily budget reminders.
- Budget templates are a meaningful product feature and should be treated as first-class in future UX work.
- The phone dock is `Today`, `Money`, the centre add button (menu: Add manually, Voice assistant), `Tasks` and `Calendar`. From 1024px a left rail shows the New entry button with the same menu, then `Today`, `Money`, `Tasks`, `Calendar` and `Insights`. Insights also opens from the icon button beside Money's subtabs and from Today's spending trend sheet. `/dashboard?open=<destination>` deep-links to any of them, and `?open=assistant` opens the assistant (the Android "Speak" shortcut). The last destination and Money subtab are remembered on the device.
- The installed app (Android first) has a maskable icon and Speak, Calendar and Tasks shortcuts. The on-screen keyboard resizes the page, so bottom sheets stay above it.
- `Money` owns the `Budget` (default), `Ledger`, `Recurring` and `Goals` subtabs so recording, planning, automation and long-term saving stay together. Only Money shows the month switcher.
- The `Today` surface is optimized around one safe-to-spend answer with a seven-day sparkline and month runway, then every transaction saved for the current local day, today's events (only when there are any), a Focus list that mirrors every task assigned to the Tasks `Today` subtab (with one-tap completion and an inline add field), and budgets close to their limit. On desktop, activity sits in the left column and events, Focus and budgets to watch in the right. Notifications stay in the header exception queue.
- Event and task reminder times reach the user through Telegram only; the only web push is the morning due-soon task reminder.
- The Tasks workspace is intentionally lightweight and global. The `Plan` subtab adds nested long-term planning and milestones, but it should not become a full project-management board, dependency graph, or Gantt editor.
- Insights is a decision-first period review: a plain-language summary first, then the strip, category bars and pace chart, then the transactions behind them. It owns its own period control, separate from Money's month.
