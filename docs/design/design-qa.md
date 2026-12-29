# Sophos frontend QA

The verification record for the current interface. Re-run and replace this file after any frontend revamp; it describes only the latest pass.

## Reference captures

- Phone, light, English: `docs/design/references/sophos-today-390-light.png` (390 × 844)
- Desktop: `docs/design/references/sophos-today-1440.png` (1440 × 1000, left rail and paired Today lists)

## Functional coverage

- Shell: dock on phones, left rail from 1024px, remembered destination, Money subtab, Tasks subtab and scroll position
- Today: ink hero with contour lines, sparkline that opens the spending trend sheet, and runway; today's activity, focus tasks, budget alerts; empty state without a budget
- Capture: expense with required description and one-tap category save, task capture, edit with Delete and Undo, midnight date rollover
- Money: Budget progress and templates, day-grouped Ledger with filters, Recurring rules, Goals with ring, chart and contribution Undo
- Tasks: Today, All, Plan and Completed; one-field add, complete and delete with Undo, groups, drag ordering, plan nodes
- Insights: period control, lead sentence, category bars, pace chart, drilldown
- Date and selector controls: themed calendar behind Pick a date (capture, task due), date fields in plans and Insights custom range, month picker for goal deadlines, day-of-month grid and weekday row for recurring rules, restyled select menus
- Profile menu: theme, language and daily-limit mode; notifications mark read
- Sign-in and sign-up at 320px; offline banner

## Responsive and theme coverage

- Widths 320, 360, 390, 430, 768 and 1440: no document or element scrolls sideways on any destination
- Light and dark, English and Simplified Chinese, checked on every destination at 390px and on desktop at 1440px
- No browser console errors or uncaught page errors on the preview destinations

## Automated verification

- `npm run typecheck`: passed
- `npm run check:i18n`: passed (492 keys)
- `npm run lint`: passed
- `npm run build`: passed; largest chunk is the Firebase vendor chunk at 353 kB (109 kB gzip), below Vite's 500 kB advisory
- `npm run test:playwright`: 37 passed with one worker

The Playwright suite runs against the Vite dev server. In slow sandboxes, running many workers at once can make the first cold page load exceed the 60s test timeout; a single worker (`--workers=1`) is reliable there. The midnight rollover test pauses the browser clock after load so a slow load cannot cross midnight on its own.
