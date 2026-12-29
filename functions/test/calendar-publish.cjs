const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { test } = require('node:test');

const event = {
  title: 'Dentist', note: '', location: '', start: '2026-12-20T09:00', end: '2026-12-20T10:00',
  allDay: false, color: 'blue', repeat: null, exceptions: [], reminderMinutes: 30,
};

/** Loads the publisher with three events and a Google that answers `statuses` in turn, then 200. */
function load(statuses, link) {
  const saves = [];
  const ids = ['a', 'b', 'c'];
  const db = {
    doc: (path) => ({
      get: async () => path.startsWith('googleCalendarLinks/') ?
        { data: () => link } : { exists: true, data: () => event },
    }),
    collection: () => ({ select: () => ({ get: async () => ({ docs: ids.map((id) => ({ id })) }) }) }),
  };
  const reply = (status, body = {}) => ({
    ok: status < 300, status, json: async () => body, text: async () => '', clone() { return this; },
  });
  const modules = {
    'node:crypto': require('node:crypto'),
    './shared/calendar': require('../lib/shared/calendar'),
    'firebase-admin/firestore': { getFirestore: () => db, Timestamp: {} },
    'firebase-functions/params': { defineSecret: () => ({ value: () => 'x' }) },
    'firebase-functions/v2/https': { onCall: (_, fn) => fn, onRequest: (_, fn) => fn },
    'firebase-functions/v2/firestore': { onDocumentWritten: (options, fn) => Object.assign(fn, { options }) },
    'firebase-functions/logger': { warn() {} },
  };
  const exported = {};
  runInNewContext(readFileSync(require.resolve('../lib/googleCalendar.js'), 'utf8'), {
    exports: exported, process, URL, URLSearchParams, require: (name) => modules[name],
    fetch: async (url) => {
      if (String(url).includes('/token')) return reply(200, { access_token: 't', expires_in: 3600 });
      saves.push(url);
      return reply(statuses.shift() ?? 200);
    },
  });
  const publish = (time = new Date()) => exported.publishAllOnConnect({
    time: time.toISOString(), params: { uid: 'u1' },
    data: { before: { data: () => undefined }, after: { data: () => ({ refreshToken: 'new', calendarId: 'cal' }) } },
  });
  return { publish, saves, options: exported.publishAllOnConnect.options };
}
const current = { refreshToken: 'new', calendarId: 'cal' };

test('a Google outage fails the first publish so that it is retried', async () => {
  const { publish, saves, options } = load([200, 503], current);
  assert.equal(options.retry, true);
  await assert.rejects(publish(), /503/);
  await publish();
  assert.equal(saves.length, 2 + 3);
});

test('one event Google refuses does not hold back the rest', async () => {
  const { publish, saves } = load([400], current);
  await assert.rejects(publish(), /400/);
  assert.equal(saves.length, 3);
});

test('retries stop after a day, or once the link was replaced or removed', async () => {
  for (const [link, time] of [
    [current, new Date(Date.now() - 25 * 60 * 60_000)],
    [{ refreshToken: 'newer', calendarId: 'cal' }], [undefined],
  ]) {
    const { publish, saves } = load([], link);
    await publish(time);
    assert.equal(saves.length, 0);
  }
});
