const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { test } = require('node:test');

test('lifetime totals are recounted from the ledger, whatever was stored', async () => {
  const months = [
    { entries: [{ type: 'Income', amount: 3000 }, { type: 'Expense', amount: 900 }] },
    { entries: [{ type: 'Expense', amount: 100 }, { type: 'Savings', amount: 250 }, { type: 'Investment', amount: 50 }] },
    {},
  ];
  let profile = { lifetimeSpending: 7, lifetimeSavings: 7, lifetimeNetSavings: 7 };
  const ledger = {};
  const userRef = { collection: () => ledger };
  const db = {
    collection: () => ({ doc: () => userRef }),
    runTransaction: (callback) => callback({
      get: async (target) => target === ledger ?
        { docs: months.map((month) => ({ data: () => month })) } : { exists: !!profile },
      update: (target, updates) => { profile = { ...profile, ...updates }; },
    }),
  };
  const modules = {
    './assistant': {}, './reminders': {}, './telegram': {}, './taskReminders': {},
    './googleCalendar': {}, './shared/calendar': {}, './dates': require('../lib/dates'),
    'firebase-admin/app': { initializeApp() {} },
    'firebase-admin/firestore': { getFirestore: () => db },
    'firebase-functions/v2/firestore': { onDocumentWritten: (_, fn) => fn },
    'firebase-functions/v2/scheduler': { onSchedule: (_, fn) => fn },
    'firebase-functions/logger': { warn() {} },
    '@google-cloud/firestore': { v1: { FirestoreAdminClient: class {} } },
  };
  const exported = {};
  runInNewContext(readFileSync(require.resolve('../lib/index.js'), 'utf8'), {
    exports: exported, require: (name) => modules[name],
  });
  const write = () => exported.updateLifetimeTotals({ params: { userId: 'u1' } });

  const expected = { lifetimeSpending: 1000, lifetimeSavings: 250, lifetimeNetSavings: 2000 };
  await write();
  assert.deepEqual({ ...profile }, expected);
  await write();
  assert.deepEqual({ ...profile }, expected, 'a repeated delivery changes nothing');
  profile = undefined;
  await write();
  assert.equal(profile, undefined, 'a deleted profile is not recreated');
});
