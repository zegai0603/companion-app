# Budget Tracker Style Inspiration

Last revised: 2026-10-18 (frontend revamp)

This document holds the visual direction and the research behind it. `PRODUCT.md` is the canonical design context and `DESIGN.md` the implementation contract (tokens, primitives, patterns); this file explains why they look the way they do.

## Current Direction

The 2026-10 revamp rebuilt every screen on one token system after an audit found that most inconsistency came from the foundations: two stylesheets with conflicting tokens, no shared type, radius or breakpoint scales, colour overrides keyed on class names, a DOM-rewriting translator that also translated user data, several money and date formatters, and different delete, edit and error patterns on every screen.

### Look
- Clean and professional rather than "premium effects": quiet background and surfaces, hairline borders, no shadows on in-page surfaces, no gradients, no icon tiles, no kicker labels, sentence-case headings.
- One brand accent, mineral blue. Semantic colour only for state: positive, caution, negative. Eight muted category hues give spending categories a consistent identity (icon badge, bars, chart segments).
- IBM Plex Sans only (Manrope was dropped), six sizes, tabular numerals. The safe-to-spend figure is the largest type in the app.
- The only material is a deep ink panel with faint topographic contour lines, on the Today hero and the sign-in band. It replaced a photographic blue texture that read as stock imagery.
- Light and dark are designed together; the theme follows the system unless the user picks one.

### Structure
- Four dock destinations (Today, Money, Tasks, Calendar) around one centre add button whose menu offers Add manually or Voice assistant. Goals is Money's fourth subtab. Insights opens from an icon beside Money's subtabs, so the dock stays at four. Desktop shows the four plus Insights in a left rail under a "New entry" button with the same menu.
- The header holds only the mark, the screen title, a save-status icon (only while offline, syncing or failed), the bell and the avatar. Theme, language, the daily-limit mode and task reminders live in the profile menu. Money alone adds a month switcher row.
- Today: safe-to-spend hero (seven-day sparkline that opens the month's spending trend, month runway), today's activity, today's events (only when there are any), Focus tasks with an inline add field, budgets to watch. On desktop, activity sits on the left, with events, Focus and budgets to watch on the right.
- Calendar aims to be the only calendar the user needs: Month, Week, Day and Agenda, events in task-group colours, due tasks dashed beside them, rare actions (search, import) in one ⋯ menu.
- Money opens on Budget (progress per category), then Ledger (grouped by day), Recurring and Goals (ring, pace sentence, contribution action).
- Insights tells one period story: a sentence, one metric strip, category bars, a cumulative pace line and the transaction drilldown, with its own period control.
- Under the Personal daily limit the pace charts keep the same marks and add one: a dotted forecast line in the primary colour at reduced opacity, from today to month end, with its total in the legend. What Personal learned (or that it is still on Dynamic) is one muted sentence near the chart, not a banner.

### Interaction
- Voice: choosing Voice assistant from the add menu starts listening, one stops, one saves the reviewed proposals. The assistant proposes and the user confirms; it never saves a misheard sentence.
- "Add manually" in the assistant opens one capture sheet for expense, income, saving and task, remembering the last type. Money capture is amount, required description, then a category tap that saves.
- Deletes and completions are immediate with Undo; confirmation dialogs remain only for bulk or irreversible actions.
- Sheets rise from the bottom on phones and centre from 600px. Touch targets are 44px. Remembered choices (tab, subtab, filters, capture type) cut repeat taps.
- Dates and choices never fall back to browser-native widgets, which look different on every phone and ignore dark mode. Common dates are chips (Today, Yesterday, Tomorrow); any other day opens the app's own calendar popover. Short fixed sets are segmented rows (frequency, weekday); longer sets use the themed select menu or a number grid (day of month).

## Canvas UI Reference Boundary
[Canvas UI](https://github.com/DavidHDev/canvas-ui) stays an occasional visual reference only. Do not add Canvas UI, WebGL, Three.js or copied canvas engines to the bundle; Sophos's quality comes from hierarchy, type and consistent primitives, not effects.

## Purpose
This document captures current design patterns from leading budget-tracking products and translates them into a usable visual direction for this codebase. The goal is not to clone any one product. The goal is to borrow the strongest interaction and presentation ideas, then apply them to this project's own brand and architecture.

## Research Inputs
Reviewed on 2026-03-28:

- Copilot Money dashboard and cash flow help content
- Monarch budgeting feature pages
- Quicken Simplifi Spending Plan help content
- PocketGuard feature and savings-goal pages
- YNAB release notes and home/reflect updates

Reviewed on 2026-05-31 for long-term task planning:

- Todoist sections and task view patterns for project phases and subtask progress
- ClickUp nested subtasks for expandable hierarchy expectations
- Asana timeline and Linear milestones for milestone-led planning without overloading every task row
- Apple and Material list guidance for mobile hierarchy, disclosure, and compact row actions

## What The Strongest Products Have In Common

### 1. One headline number anchors the experience
The best products give the user one immediate answer:

- Copilot uses `Free to Spend`
- Simplifi uses `Left This Month`
- PocketGuard emphasizes leftover spending money after necessities
- Monarch's flex budgeting narrows focus to one flexible-spend number

Implication for this app:
- the first dashboard block should clearly answer "what can I spend today or this month?"
- secondary data should support that answer, not compete with it

### 2. Planning is flexible, not overly doctrinaire
Monarch stresses flexible vs category budgeting. Simplifi separates bills, planned spend, other spend, and goals. PocketGuard mixes recurring, leftovers, and goals. The shared pattern is that good finance UX bends around real life instead of forcing a single rigid method.

Implication for this app:
- keep both fixed and dynamic daily-budget modes
- treat budget templates as a major UX accelerator, not a hidden admin feature
- recurring items, bills, and goals should sit closer to budget planning in the information hierarchy

### 3. The home screen is a command center, not a report dump
YNAB's recent product direction keeps the home view centered on priorities, recurring awareness, and fast actions. Copilot's dashboard mixes review queues, budget snapshots, upcoming recurrings, and net cash flow.

Implication for this app:
- overview should prioritize action and exception handling
- show due-soon recurring items, budget risks, and top goal progress before deep analytics
- quick-add actions should remain close to the top of the dashboard

### 4. Progress is visual, compact, and repeated
Monarch leans on progress bars and trend views. Copilot uses charts with comparisons and category detail. Simplifi layers sections that can expand into transactions. PocketGuard connects goals with suggested contributions and notification support.

Implication for this app:
- repeated visual language matters more than fancy one-off widgets
- use compact progress bars, ring visuals, stacked bars, and dense summary chips
- every headline metric should have a drill-down path into transactions or category detail

### 5. Good finance products feel calm, not gamified
Even when colorful, the strongest apps feel controlled. They rely on whitespace, restrained surfaces, and clearly encoded state. They do not read like a neon crypto dashboard.

Implication for this app:
- keep emotional tone reassuring and precise
- reserve strong color for status, risk, and progress, not decoration everywhere


## Copy Tone
- direct
- low-drama
- practical
- specific about what changed and why it matters
- translation should preserve the same concise, practical tone in Simplified Chinese rather than adding explanatory marketing copy

Examples of preferred tone:

- `You have $42.10 left for today.`
- `Food is 84% used with 3 days left.`
- `Recurring bills due this week: 2.`
- `Due tomorrow. Add it to today if you want to finish it now.`
- `Backlog is clear.`

Avoid vague or hype-driven phrasing.

## What To Borrow
- a single leftover/safe-to-spend headline number
- flexible budget framing instead of one rigid method
- visible recurring/bills context near spending guidance
- goal progress that feels integrated with monthly planning
- analytics that drill down from summary to category to transaction

## What To Avoid
- cloning another brand's layout or color story too literally
- filling every panel with gradients and motion
- making charts the first thing the user sees before actionable guidance
- hiding template, recurring, or goal context too deep in modal-only flows
- treating the dashboard like a report archive instead of a decision surface
- turning the task workspace into a colorful project-management board with heavy badges, kanban chrome, or decorative drag handles

## Sources
- [Canvas UI repository](https://github.com/DavidHDev/canvas-ui)
- [Copilot Dashboard Tab Overview](https://help.copilot.money/en/articles/6045480-dashboard-tab-overview)
- [Copilot Cash Flow Tab Overview](https://help.copilot.money/en/articles/9682232-cash-flow-tab-overview)
- [Monarch Budgeting Features](https://www.monarch.com/features/budgeting)
- [Quicken Simplifi Spending Plan](https://support.simplifi.quicken.com/en/articles/4212702-understanding-your-spending-plan)
- [PocketGuard Savings Goals](https://pocketguard.com/savings-goals/)
- [YNAB What's New](https://www.ynab.com/whats-new)
