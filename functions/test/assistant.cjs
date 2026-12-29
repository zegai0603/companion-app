const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');

Object.assign(process.env, {
  GEMINI_API_KEY: 'test-key', TELEGRAM_DAILY_TODO_USER_ID: 'owner',
  TELEGRAM_BOT_TOKEN: 'test-token', TELEGRAM_DAILY_TODO_CHAT_ID: '123',
});
const { assistant } = require('../lib/assistant.js');
const { assistantInstructions, sanitizeAssistantReply } = require('../lib/shared/assistant.js');

const realFetch = global.fetch;
afterEach(() => { global.fetch = realFetch; });
const call = (data, uid = 'owner') => assistant.run({ data, auth: uid ? { uid } : undefined });
const reply = (value, extra = []) => async () => ({
  ok: true, status: 200,
  json: async () => ({ candidates: [{ content: { parts: [...extra, { text: JSON.stringify(value) }] } }] }),
});
const only = (action) => sanitizeAssistantReply({ transcript: 't', actions: [action] }, '2026-12-15').actions[0];

test('only the signed-in owner can spend Gemini quota', async () => {
  global.fetch = () => assert.fail('must not reach Gemini');
  await assert.rejects(call({ text: 'hi' }, null), { code: 'unauthenticated' });
  await assert.rejects(call({ text: 'hi' }, 'stranger'), { code: 'permission-denied' });
  for (const data of [undefined, {}, { text: ' ' }, { text: 'x'.repeat(2001) },
    { audio: 'AAAA', mimeType: 'text/html' }, { audio: 'not base64!', mimeType: 'audio/webm' }]) {
    await assert.rejects(call(data), { code: 'invalid-argument' });
  }
});

test('audio is sent inline with the key in a header, and thoughts are ignored', async () => {
  let sent;
  const respond = reply({ transcript: 'Lunch 12', actions: [{ kind: 'transaction_add', title: 'Lunch', amount: 12, category: 'Food' }] },
    [{ text: 'thinking', thought: true }]);
  global.fetch = async (url, options) => { sent = { url, ...options, body: JSON.parse(options.body) }; return respond(); };
  const result = await call({ audio: 'AAAA', mimeType: 'audio/mp4' });
  assert.ok(!sent.url.includes('test-key'));
  assert.equal(sent.headers['x-goog-api-key'], 'test-key');
  assert.deepEqual(sent.body.contents[0].parts, [{ inlineData: { mimeType: 'audio/m4a', data: 'AAAA' } }]);
  assert.equal(result.transcript, 'Lunch 12');
  assert.equal(result.actions[0].transactionType, 'Expense');
});

test('quota, outage, and unreadable replies map to safe errors', async () => {
  for (const [response, code] of [
    [{ ok: false, status: 429 }, 'resource-exhausted'],
    [{ ok: false, status: 500 }, 'unavailable'],
    [{ ok: true, json: async () => ({ candidates: [] }) }, 'unavailable'],
  ]) {
    global.fetch = async () => response;
    await assert.rejects(call({ text: 'hi' }), { code });
  }
  global.fetch = async () => { throw Error('test-key'); };
  await assert.rejects(call({ text: 'hi' }), (error) => !error.message.includes('test-key'));
});

test('model output is reduced to safe, complete actions', () => {
  const expense = only({ kind: 'transaction_add', title: ' Lunch ', amount: 12.345, category: 'Salary', date: '2026-02-30' });
  assert.deepEqual([expense.title, expense.amount, expense.category, expense.date], ['Lunch', 12.35, 'Miscellaneous', '2026-12-15']);
  for (const bad of [
    null, 'x', { kind: 'wipe_everything' }, { kind: 'transaction_add', title: 'Lunch' },
    { kind: 'transaction_add', title: 'Lunch', amount: -5 }, { kind: 'task_add' },
    { kind: 'task_update', target: 'rent' }, { kind: 'delete', target: 'rent' },
    { kind: 'question' }, { kind: 'activity_log' },
  ]) assert.equal(only(bad), undefined, JSON.stringify(bad));
  const night = only({ kind: 'event_add', title: 'Party', date: '2026-12-31', time: '22:00', endTime: '01:00' });
  assert.equal(night.endDate, '2027-01-01');
  assert.equal(only({ kind: 'task_add', title: 'Call', time: '17:00' }).date, '2026-12-15');
  const { question } = only({ kind: 'question', question: { subject: 'transactions', measure: 'total', from: '2026-12-31', to: '2026-12-01', keywords: ['kopi', 5, ''] } });
  assert.deepEqual([question.from, question.to, question.keywords], ['2026-12-01', '2026-12-31', ['kopi']]);
  const forecast = only({ kind: 'question', question: { subject: 'forecast', from: '2027-01-01', category: 'Food' } }).question;
  assert.deepEqual([forecast.subject, forecast.from, forecast.category], ['forecast', '2027-01-01', 'Food']);
});

test('a review card never shows a detail that its kind cannot store', () => {
  const extra = { amount: 900, category: 'Bills', endTime: '19:00', location: 'Bank', reminderMinutes: 30 };
  const task = only({ kind: 'task_add', title: 'Pay rent', date: '2026-12-18', time: '18:00', repeat: 'weekly', repeatWeekdays: [5], ...extra });
  assert.deepEqual([task.amount, task.category, task.endTime, task.location, task.reminderMinutes], [null, null, null, null, null]);
  assert.deepEqual([task.kind, task.repeat, task.time, task.note], ['task_add', 'weekly', '18:00', 'Bank']);
  const bill = only({ kind: 'transaction_add', title: 'Netflix', amount: 15, repeat: 'monthly', repeatUntil: '2027-12-31', note: 'x', time: '10:00' });
  assert.deepEqual([bill.repeat, bill.repeatUntil, bill.note, bill.time], [null, null, null, null]);
  // A change that cannot be stored is not a change.
  assert.equal(only({ kind: 'task_update', target: 'rent', amount: 5 }), undefined);
});

test('a to-do with a repeat that tasks lack becomes an event', () => {
  for (const rule of [{ repeatInterval: 2 }, { repeatWeekdays: [1, 3] }, { repeatUntil: '2027-01-31' }]) {
    const plants = only({ kind: 'task_add', title: 'Water plants', time: '08:00', repeat: 'weekly', ...rule });
    assert.deepEqual([plants.kind, plants.date, plants.reminderMinutes], ['event_add', '2026-12-15', 0]);
  }
  const named = only({ kind: 'delete', entity: 'event', target: 'gym', targetDate: '2026-12-18' });
  assert.equal(named.targetDate, '2026-12-18');
});

test('requests the app cannot do exactly are refused, not approximated', () => {
  const reply = sanitizeAssistantReply({
    transcript: 'Forecast next month and add lunch 12',
    unsupported: [' forecast next month ', 7, '', 'x'.repeat(300)],
    actions: [{ kind: 'transaction_add', title: 'Lunch', amount: 12, transactionType: 'Expense', category: 'Food' }],
  }, '2026-12-15');
  assert.deepEqual(reply.unsupported, ['forecast next month', 'x'.repeat(200)]);
  assert.equal(reply.actions.length, 1);
  assert.deepEqual(sanitizeAssistantReply({ transcript: 'hi', actions: [] }, '2026-12-15').unsupported, []);
  assert.match(assistantInstructions('2026-12-15T09:00'), /unsupported:[\s\S]*forecasts/);
  assert.match(assistantInstructions('2026-12-15T09:00'), /subject forecast is how much they are likely to spend this month or next/);
});
