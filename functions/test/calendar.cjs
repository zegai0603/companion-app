const assert = require('node:assert/strict');
const { test } = require('node:test');
const c = require('../lib/shared/calendar.js');

const event = (patch = {}) => ({
  id: 'e', title: 'Event', note: '', location: '', start: '2026-12-15T09:00',
  end: '2026-12-15T10:00', allDay: false, color: 'blue', repeat: null,
  exceptions: [], reminderMinutes: null, ...patch,
});
const repeat = (patch) => ({ interval: 1, weekdays: [], nth: null, until: null, ...patch });
const days = (item, from, to) => c.expandEvents([item], from, to).map((o) => o.day);

test('weekly rules honour weekdays, interval, until, and exceptions', () => {
  // 15 Dec 2026 is a Tuesday.
  const item = event({
    repeat: repeat({ frequency: 'weekly', interval: 2, weekdays: [0, 2, 4], until: '2027-01-14' }),
    exceptions: ['2026-12-17'],
  });
  assert.deepEqual(days(item, '2026-12-01', '2027-02-01'), [
    '2026-12-15', '2026-12-20', '2026-12-29', '2026-12-31', '2027-01-03',
    '2027-01-12', '2027-01-14',
  ]);
  assert.deepEqual(days(item, '2027-01-04', '2027-01-13'), ['2027-01-12'], 'jumping ahead keeps the phase');
});

test('daily and month rules skip impossible dates', () => {
  assert.deepEqual(days(event({ repeat: repeat({ frequency: 'daily', interval: 3 }) }),
    '2027-01-01', '2027-01-08'), ['2027-01-02', '2027-01-05', '2027-01-08']);
  assert.deepEqual(days(event({ start: '2026-12-31T09:00', end: '2026-12-31T10:00',
    repeat: repeat({ frequency: 'monthly' }) }), '2026-12-01', '2027-04-30'),
  ['2026-12-31', '2027-01-31', '2027-03-31']);
  assert.deepEqual(days(event({ repeat: repeat({ frequency: 'monthly', nth: 3 }) }),
    '2026-12-01', '2027-02-28'), ['2026-12-15', '2027-01-19', '2027-02-16']);
  assert.deepEqual(days(event({ start: '2026-12-29T09:00', end: '2026-12-29T10:00',
    repeat: repeat({ frequency: 'monthly', nth: -1 }) }), '2026-12-01', '2027-02-28'),
  ['2026-12-29', '2027-01-26', '2027-02-23']);
  assert.deepEqual(days(event({ start: '2028-02-29', end: '2028-02-29', allDay: true,
    repeat: repeat({ frequency: 'yearly' }) }), '2028-01-01', '2032-12-31'),
  ['2028-02-29', '2032-02-29']);
});

test('multi-day and midnight events occupy the right days', () => {
  const trip = event({ start: '2026-12-30', end: '2027-01-02', allDay: true });
  assert.deepEqual(days(trip, '2027-01-02', '2027-01-05'), ['2026-12-30']);
  assert.deepEqual(days(trip, '2027-01-03', '2027-01-05'), []);
  const late = event({ start: '2026-12-15T22:00', end: '2026-12-16T00:00' });
  assert.equal(c.expandEvents([late], '2026-12-15', '2026-12-16')[0].lastDay, '2026-12-15');
  assert.equal(c.eventLastDay(late), '2026-12-15');
  assert.equal(c.eventLastDay(event({ repeat: repeat({ frequency: 'daily' }) })), c.OPEN_ENDED_DAY);
});

test('reminders use Kuala Lumpur time and advance through a series', () => {
  const weekly = event({ reminderMinutes: 30, repeat: repeat({ frequency: 'weekly' }) });
  const before = Date.parse('2026-12-15T00:00:00Z');
  const first = c.nextEventReminder(weekly, before);
  assert.equal(first.at.toISOString(), '2026-12-15T00:30:00.000Z');
  assert.equal(c.occurrenceForReminder(weekly, first.at).day, '2026-12-15');
  const second = c.nextEventReminder(weekly, first.at.getTime());
  assert.equal(second.at.toISOString(), '2026-12-22T00:30:00.000Z');
  // A reminder that falls on the day before its event is still found.
  const early = event({ start: '2026-12-16T00:10', end: '2026-12-16T01:00', reminderMinutes: 1440 });
  assert.equal(c.nextEventReminder(early, Date.parse('2026-12-14T00:00:00Z')).at.toISOString(),
    '2026-12-14T16:10:00.000Z');
  assert.equal(c.nextEventReminder(early, Date.parse('2026-12-15T00:00:00Z')), null);
  const holiday = event({ start: '2026-12-25', end: '2026-12-25', allDay: true, reminderMinutes: 0 });
  assert.equal(c.nextEventReminder(holiday, before).at.toISOString(), '2026-12-25T01:00:00.000Z');
});

test('task reminders follow the due date and the next repeat', () => {
  const now = Date.parse('2026-12-15T00:00:00Z');
  const task = { status: 'incomplete', dueDate: '2026-12-15', dueTime: '17:00' };
  assert.equal(c.nextTaskReminder(task, now).toISOString(), '2026-12-15T09:00:00.000Z');
  assert.equal(c.nextTaskReminder({ ...task, status: 'completed' }, now), null);
  assert.equal(c.nextTaskReminder({ ...task, status: 'completed', nextRecurringDueDate: '2026-12-16' }, now)
    .toISOString(), '2026-12-16T09:00:00.000Z');
  assert.equal(c.nextTaskReminder({ ...task, dueTime: '07:00' }, now), null, 'past reminders never fire late');
});

test('invalid events are rejected', () => {
  assert.equal(c.validateEvent(event()), null);
  assert.ok(c.validateEvent(event({ title: ' ' })));
  assert.ok(c.validateEvent(event({ end: '2026-12-15T08:00' })));
  assert.ok(c.validateEvent(event({ start: '2026-02-31T09:00' })));
});
