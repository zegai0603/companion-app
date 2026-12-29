## Design Context

### Users
People managing their own money and their own day. They open Sophos several times a day, mostly on a phone, to answer one question ("how much can I spend today?"), log a purchase or an appointment in a few seconds (often by voice), tick off what they planned, and occasionally step back to adjust a budget, a goal or a long-term plan. The main device is an Android phone.

### Brand personality
Calm, practical, assured. The app should feel like a well-made personal instrument: trustworthy every day, never playful, luxurious or hyper-technical. Users should understand their situation within a glance of opening it.

### Product shape
`Sophos` is a personal command center for money **and** tasks/plans, not a finance-only tracker. Four destinations in the phone dock:

- **Today**: the safe-to-spend answer, today's activity and events, today's focus tasks and budgets close to their limit.
- **Money**: Budget (default), Ledger, Recurring and Goals for the month chosen in the header, with Insights one tap away.
- **Tasks**: Today, All, Plan and Completed.
- **Calendar**: Month, Week, Day and Agenda, good enough to be the user's only calendar.

**Insights** (one period story with its own period control) opens from Money and Today's spending trend. The desktop rail adds Insights.

One add button sits in the centre of the dock ("New entry" in the desktop rail). Its menu offers Add manually, which opens the capture sheet for expenses, income, savings/investments and tasks, or Voice assistant, which opens the assistant listening at once; requests become proposals the user reviews before anything is saved, and questions are answered from the user's own records. The assistant sheet also keeps an "Add manually" shortcut.

### Aesthetic direction
- Light-first, with an equally finished dark theme that follows the system by default.
- One brand accent (mineral blue). Colour otherwise only means state: positive (under budget, income), caution (close to a limit, due soon), negative (over budget, overdue). Eight muted category hues identify spending categories.
- One typeface (IBM Plex Sans), one type scale, tabular numerals for every amount. Numbers are the main visual.
- Quiet surfaces: background, surface and a second surface tone; hairline borders; no shadows except on floating layers.
- The only material is a deep ink panel with faint topographic contour lines, used only on the Today hero and the sign-in band.
- Browser and installed-app identity use the name `Sophos` (Greek for "the wise") and the owl mark (ear tufts, two ring eyes, small beak) on mineral blue. The name stays in Latin letters in Simplified Chinese too.

Anti-direction: glowing fintech dashboards, gradient KPI grids, glassmorphism, decorative icon tiles, kicker labels above every heading, uppercase letter-spaced labels, card-inside-card layouts, emoji, marketing copy inside the app.

### Design principles
1. **Lead with the answer.** Every screen opens with the one number or list that drives a decision (safe to spend, budget left, goal progress, the period story), then supporting facts, then detail and settings.
2. **Frequent actions take one or two taps.** Speaking a change is one tap to start, one to stop, one to save. Logging an expense by hand is amount, description, one category tap. Completing a task is one tap. Deletes and completions happen at once and offer Undo instead of asking first. Remembered choices (last capture type, last tab and subtab, filters, daily-limit mode) save repeat taps.
3. **Visible visuals for what is seen often.** Progress bars on budgets, a seven-day sparkline (tap it for this month's spending trend) and month runway on Today, a ring for goal progress, horizontal category bars and a pace line in Insights. Charts are simple, labelled and token-coloured.
4. **One metric strip per view at most**, label over value, and never the same number twice on one screen.
5. **Lists are flat and divided.** One row pattern everywhere: leading visual, one title line, one meta line, trailing amount or control, an optional 3px state edge.
6. **Mobile first.** Design at 360–430px, verify at 320px, then widen at 600px (dialogs centre) and 1024px (left rail, wider content, Today pairs its lists). Touch targets are at least 44px. Sheets rise from the bottom on phones.
7. **Plain words.** Sentence case, short labels, no jargon. English and Simplified Chinese carry the same hierarchy and stay concise; user-entered text is never translated.
8. **Notifications are an exception queue**, not a digest. The one scheduled push is the opt-in morning task reminder, sent only when tasks are due soon or overdue; event and task reminder times go to Telegram. Settings live in the profile menu, not in the header.
9. **The assistant proposes, the user confirms.** It never saves from a misheard sentence: one editable line per change, the matched record named, and the filters behind every answer stated. It is never a chat surface that replaces the workspaces.
10. **Entries are never lost.** Offline saves wait on the device and say so with one quiet header icon.
11. **Calm motion.** 150–200ms feedback for press, selection and sheets only; reduced motion removes it.

`DESIGN.md` describes how these principles are implemented (tokens, primitives, patterns). `docs/design/budget-tracker-style-inspiration.md` holds the research and references behind them.
