const assert = require('node:assert/strict');
const { afterEach, beforeEach, mock, test } = require('node:test');
const { Timestamp } = require('firebase-admin/firestore');
const { initializeApp } = require('firebase-admin/app');
const { Firestore } = require('@google-cloud/firestore');

Object.assign(process.env, {
  TELEGRAM_DAILY_TODO_USER_ID: 'owner', TELEGRAM_BOT_TOKEN: 'test-token',
  TELEGRAM_DAILY_TODO_CHAT_ID: '123', GCLOUD_PROJECT: 'demo-test',
});
initializeApp({ projectId: 'demo-test' });
const { sendDueReminders } = require('../lib/reminders.js');

const at = (iso) => Timestamp.fromDate(new Date(iso));
const event = (patch = {}) => ({
  id: 'dentist', title: 'Dentist', note: '', location: 'Clinic <2>', start: '2026-12-15T09:00',
  end: '2026-12-15T10:00', allDay: false, color: 'blue', repeat: null, exceptions: [], reminderMinutes: 30, ...patch,
});
let store, messages, realFetch;
const makeRef = (kind, id) => ({ id, kind });

beforeEach(() => {
  realFetch = global.fetch;
  messages = [];
  store = { events: {}, tasks: {} };
  global.fetch = async (_, options) => { messages.push(JSON.parse(options.body).text); return { ok: true, json: async () => ({ ok: true }) }; };
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-15T00:30:20Z') });
  mock.method(Firestore.prototype, 'collection', (name) => {
    assert.equal(name, 'users');
    return { doc: (uid) => {
      assert.equal(uid, 'owner');
      return { collection: (kind) => {
        let limit;
        const query = {
          where: (field, operator, value) => { assert.equal(field, 'nextReminderAt'); limit = value; return query; },
          orderBy: () => query, limit: () => query,
          get: async () => ({ docs: Object.entries(store[kind])
            .filter(([, data]) => data.nextReminderAt && data.nextReminderAt.toMillis() <= limit.toMillis())
            .map(([id]) => ({ ref: makeRef(kind, id) })) }),
        };
        return query;
      } };
    } };
  });
  mock.method(Firestore.prototype, 'runTransaction', async (callback) => callback({
    get: async (ref) => ({ data: () => store[ref.kind][ref.id] }),
    update: (ref, data) => Object.assign(store[ref.kind][ref.id], data),
  }));
});
afterEach(() => { global.fetch = realFetch; mock.restoreAll(); mock.timers.reset(); });

test('due reminders send once, escape text, and advance a series', async () => {
  store.events.dentist = { ...event({ repeat: { frequency: 'weekly', interval: 1, weekdays: [], nth: null, until: null } }), nextReminderAt: at('2026-12-15T00:30:00Z') };
  store.tasks.rent = { title: 'Pay rent', status: 'incomplete', dueDate: '2026-12-15', dueTime: '08:30', nextReminderAt: at('2026-12-15T00:30:00Z') };
  store.tasks.later = { title: 'Later', status: 'incomplete', dueDate: '2026-12-15', dueTime: '09:30', nextReminderAt: at('2026-12-15T01:30:00Z') };
  await sendDueReminders.run({});
  await sendDueReminders.run({});
  assert.equal(messages.length, 2);
  assert.match(messages[0], /Dentist[\s\S]*09:00 to 10:00[\s\S]*Clinic &lt;2&gt;/);
  assert.match(messages[1], /Pay rent[\s\S]*2026-12-15 08:30/);
  assert.equal(store.events.dentist.nextReminderAt.toDate().toISOString(), '2026-12-22T00:30:00.000Z');
  assert.equal(store.tasks.rent.nextReminderAt, null);
});

test('completed tasks and malformed events are cleared without a message', async () => {
  store.tasks.done = { title: 'Done', status: 'completed', dueDate: '2026-12-15', dueTime: '08:30', nextReminderAt: at('2026-12-15T00:30:00Z') };
  store.events.bad = { ...event({ start: null }), nextReminderAt: at('2026-12-15T00:30:00Z') };
  await sendDueReminders.run({});
  assert.deepEqual(messages, []);
  assert.equal(store.tasks.done.nextReminderAt, null);
  assert.equal(store.events.bad.nextReminderAt, null);
});
