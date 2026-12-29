const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { test } = require('node:test');

test('task promotion stays bounded under duplicate, stale, and self events', async () => {
  let now = new Date('2026-09-13T04:00:00Z');
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now.getTime(); }
  }
  const original = {
    title: 'Due task', status: 'incomplete', dueDate: '2026-09-14',
    todayDateKey: null, todayOrder: null,
  };
  let current = { ...original };
  let reads = 0;
  let writes = 0;
  let scans = 0;
  let pushes = 0;
  let serial = Promise.resolve();
  const ref = { path: 'users/test/tasks/test' };
  const snapshot = (data) => ({ exists: !!data, data: () => data, ref });
  const db = {
    runTransaction(callback) {
      // Serialize commits as Firestore does for conflicting transactions.
      serial = serial.then(() => callback({
        get: async (target) => {
          assert.equal(target, ref);
          reads++;
          return snapshot(current);
        },
        update: (target, updates) => {
          assert.equal(target, ref);
          writes++;
          current = { ...current, ...updates };
        },
      }));
      return serial;
    },
    collection(name) {
      assert.equal(name, 'users');
      scans++;
      return { get: async () => ({ docs: [{ ref: {
        collection: () => ({ get: async () => ({ docs: [snapshot(current)] }) }),
      } }] }) };
    },
  };
  const modules = {
    './assistant': {},
    './reminders': {},
    './telegram': {},
    './dates': require('../lib/dates'),
    './shared/calendar': require('../lib/shared/calendar'),
    './googleCalendar': {},
    './taskReminders': { sendDueSoonTaskReminders: async () => { pushes++; } },
    'firebase-admin/app': { initializeApp() {} },
    'firebase-admin/firestore': {
      getFirestore: () => db, Timestamp: { now: () => now },
    },
    'firebase-functions/v2/firestore': { onDocumentWritten: (_, fn) => fn },
    'firebase-functions/v2/scheduler': { onSchedule: (_, fn) => fn },
    'firebase-functions/logger': { info() {}, warn() {}, error() {} },
    '@google-cloud/firestore': { v1: { FirestoreAdminClient: class {} } },
  };
  const exported = {};
  runInNewContext(readFileSync(require.resolve('../lib/index.js'), 'utf8'), {
    exports: exported, Date: Clock,
    require: (name) => {
      assert.ok(name in modules, `Unexpected dependency: ${name}`);
      return modules[name];
    },
  });
  assert.ok(!('sendDailyTodoTelegramDigest' in exported));
  const promote = (before, after) => exported.promoteDueSoonTaskToToday({
    data: { before: snapshot(before), after: snapshot(after) },
  });

  await Promise.all(Array.from({ length: 100 }, () => promote(undefined, original)));
  assert.equal(writes, 1, 'duplicate deliveries must commit only once');
  assert.equal(reads, 100, 'at most one document read per stale eligible event');
  assert.equal(scans, 0, 'a task event must never scan collections');
  assert.equal(current.todayDateKey, '2026-09-13');

  const promoted = { ...current };
  await promote(original, promoted);
  assert.equal(reads, 100, 'self-write must return without IO');
  current = { ...current, todayDateKey: null, todayOrder: null };
  await promote(promoted, current);
  await exported.promoteDueSoonTasksToToday();
  assert.equal(writes, 1, 'manual removal stays removed for the day');
  assert.equal(reads, 100, 'same-day sweep must skip promoted tasks');

  now = new Date('2026-09-14T04:00:00Z');
  await exported.promoteDueSoonTasksToToday();
  await exported.promoteDueSoonTasksToToday();
  assert.equal(writes, 2, 'next-day sweep promotes once, including retries');
  assert.equal(pushes, 3, 'every sweep sends the due-soon pushes');
  assert.equal(current.todayDateKey, '2026-09-14');

  current = { ...original, status: 'completed' };
  await promote(undefined, original);
  current = undefined;
  await promote(undefined, original);
  assert.equal(writes, 2, 'stale events cannot resurrect completed/deleted tasks');

  for (const patch of [
    { dueDate: '2026-02-30' }, { dueDate: '2026-10-01' },
    { planNodeType: 'plan' }, { planNodeType: 'branch' },
    { planNodeType: 'milestone' }, { title: '' },
    { todayDateKey: '2026-09-15' },
    { autoTodayPromotedForDate: '2026-09-15' },
  ]) {
    current = { ...original, ...patch };
    const priorReads = reads;
    await promote(undefined, current);
    assert.equal(reads, priorReads, 'ineligible events must do no IO');
  }
  current = { ...original, planNodeType: 'task', dueDate: '2026-09-01' };
  await promote(undefined, current);
  assert.equal(writes, 3, 'overdue plan leaf tasks still promote');
});

test('task writes keep the stored reminder time in step', async () => {
  const now = Date.parse('2026-09-13T04:00:00Z');
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const stamp = (ms) => ({ toMillis: () => ms });
  const updates = [];
  const ref = { update: async (update) => { updates.push(update.nextReminderAt?.toMillis() ?? null); } };
  const modules = {
    './assistant': {}, './reminders': {}, './telegram': {}, './taskReminders': {},
    './dates': require('../lib/dates'),
    './shared/calendar': require('../lib/shared/calendar'),
    'firebase-admin/app': { initializeApp() {} },
    'firebase-admin/firestore': {
      getFirestore: () => ({}),
      Timestamp: { now: () => stamp(now), fromDate: (date) => stamp(date.getTime()) },
    },
    'firebase-functions/v2/firestore': { onDocumentWritten: (_, fn) => fn },
    'firebase-functions/v2/scheduler': { onSchedule: (_, fn) => fn },
    'firebase-functions/logger': { info() {}, warn() {}, error() {} },
    '@google-cloud/firestore': { v1: { FirestoreAdminClient: class {} } },
  };
  const exported = {};
  runInNewContext(readFileSync(require.resolve('../lib/index.js'), 'utf8'), {
    exports: exported, Date: Clock, require: (name) => modules[name],
  });
  // Same before and after, so only the reminder sync runs.
  const write = (task) => exported.promoteDueSoonTaskToToday({
    data: { before: { data: () => task }, after: { exists: true, data: () => task, ref } },
  });
  const sixPm = Date.parse('2026-09-14T10:00:00Z'); // 18:00 in Kuala Lumpur
  const task = { title: 'Pay rent', status: 'incomplete', dueDate: '2026-09-14', dueTime: '18:00' };

  await write(task);
  await write({ ...task, nextReminderAt: stamp(sixPm) });
  await write({ ...task, status: 'completed', nextReminderAt: stamp(sixPm) });
  await write({ ...task, nextReminderAt: stamp(now - 60_000) });
  await write({ ...task, dueDate: '2026-09-15', nextReminderAt: stamp(sixPm) });

  assert.deepEqual(updates, [sixPm, null, sixPm + 86_400_000],
    'set, unchanged, cleared on completion, due ones left alone, moved with the date');
});
