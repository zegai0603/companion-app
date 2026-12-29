# Companion

> **This is a public copy of my private repo, taken on 29 December 2026.** I left out the old commit history and my own Firebase settings. I still work in the private one, so this copy may be a bit behind.

A web app I built to run my own money, tasks and calendar in one place. It opens on one number: how much I can safely spend today. In the app it is now called Sophos.

![The Today screen with sample data: what is safe to spend, today's spending and the tasks to focus on](docs/design/references/sophos-today-1440.png)

The screenshot is an earlier version with sample data.

## What it does

- **Money:** budget, ledger, recurring payments and savings goals.
- **Tasks and calendar:** daily tasks, long-term plans, repeating events and `.ics` import.
- **Assistant:** add things by voice or text.
- **Reminders:** scheduled Cloud Functions send them through Telegram and web push.
- **Two languages:** English and Simplified Chinese everywhere.
- **Offline:** entries wait on the device and sync later.

Each person can only read and write their own data (`firestore.rules`).

## Notes

The Firebase settings are placeholders. To run it, put your own in `src/firebaseConfig.js`, `public/firebase-messaging-sw.js` and `.firebaserc`. I built this with AI coding agents.

## How to run

React 19, Vite, TypeScript, Tailwind/Radix components, Firebase Authentication, Firestore, Hosting and Cloud Functions (Node 22, pinned with Volta). Use npm.

```sh
npm install
npm --prefix functions install
npm run dev
```

Preview surfaces without an account: `/preview/dashboard` and `/preview/dashboard-empty` (dev server only). Writes stay local.

## Verification

```sh
npm run typecheck
npm run lint
npm run build
npm run check:i18n
npm run test:playwright   # skips the tests that need Firestore
npm run test:emulator     # every test, with a local Firestore emulator; needs Java 21
npm --prefix functions run lint
npm --prefix functions test
```

## Deployment

Hosting, Cloud Functions and Firestore rules are deployed by hand (`firebase deploy --only hosting`, `firebase deploy --only functions`, `firebase deploy --only firestore:rules`); a functions deploy needs the Telegram secrets and `GEMINI_API_KEY`. See the engineering doc for scheduled jobs, secrets and backups.

## Maintained documentation

- [Documentation hub](docs/README.md)
- [Business rules and flows](docs/business/business-structure.md)
- [Architecture, storage and deployment](docs/engineering/project-structure.md)
- [Design direction](docs/design/budget-tracker-style-inspiration.md)
- [Product context](PRODUCT.md)
- [Interface system](DESIGN.md)
