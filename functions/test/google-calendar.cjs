const assert = require('node:assert/strict');
const { test } = require('node:test');
const { toGoogleEvent, googleEventId } = require('../lib/googleCalendar.js');

const event = (patch = {}) => ({
  id: 'abc', title: 'Dentist', note: 'Bring card', location: 'KL', start: '2026-12-15T09:00',
  end: '2026-12-15T10:00', allDay: false, color: 'blue', repeat: null,
  exceptions: [], reminderMinutes: 30, ...patch,
});
const repeat = (patch) => ({ interval: 1, weekdays: [], nth: null, until: null, ...patch });

test('timed events keep Kuala Lumpur wall time and their reminder', () => {
  const body = toGoogleEvent(event());
  assert.match(body.id, /^[0-9a-v]{40}$/);
  assert.equal(body.id, googleEventId('abc'));
  assert.deepEqual(body.start, { dateTime: '2026-12-15T09:00:00', timeZone: 'Asia/Kuala_Lumpur' });
  assert.deepEqual(body.end, { dateTime: '2026-12-15T10:00:00', timeZone: 'Asia/Kuala_Lumpur' });
  assert.deepEqual(body.recurrence, []);
  assert.deepEqual(body.reminders, { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] });
});

test('all-day events end the day after and remind from midnight', () => {
  const body = toGoogleEvent(event({ start: '2026-12-15', end: '2026-12-16', allDay: true, reminderMinutes: 600 }));
  assert.deepEqual(body.start, { date: '2026-12-15' });
  assert.deepEqual(body.end, { date: '2026-12-17' });
  // 10 hours before 09:00 is 1 hour before midnight.
  assert.deepEqual(body.reminders.overrides, [{ method: 'popup', minutes: 60 }]);
  const sameDay = toGoogleEvent(event({ start: '2026-12-15', end: '2026-12-15', allDay: true, reminderMinutes: 60 }));
  assert.deepEqual(sameDay.reminders.overrides, []);
});

test('repeat rules become RRULE and EXDATE lines', () => {
  // 15 Dec 2026 is a Tuesday.
  assert.deepEqual(toGoogleEvent(event({
    repeat: repeat({ frequency: 'weekly', interval: 2, weekdays: [2, 4], until: '2027-01-14' }),
    exceptions: ['2026-12-17'],
  })).recurrence, [
    'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270114T155900Z',
    'EXDATE;TZID=Asia/Kuala_Lumpur:20261217T090000',
  ]);
  assert.deepEqual(toGoogleEvent(event({ repeat: repeat({ frequency: 'monthly', nth: -1 }) })).recurrence,
    ['RRULE:FREQ=MONTHLY;INTERVAL=1;BYDAY=-1TU', 'EXDATE;TZID=Asia/Kuala_Lumpur:20261215T090000'],
    '15 Dec is not the last Tuesday, so Sophos skips it');
  assert.deepEqual(toGoogleEvent(event({
    start: '2026-12-15', end: '2026-12-15', allDay: true,
    repeat: repeat({ frequency: 'yearly', nth: 3, until: '2030-01-01' }),
  })).recurrence, ['RRULE:FREQ=YEARLY;INTERVAL=1;BYMONTH=12;BYDAY=3TU;UNTIL=20300101']);
});

test('a start day outside the weekly rule is excluded, as Sophos shows it', () => {
  assert.deepEqual(toGoogleEvent(event({ repeat: repeat({ frequency: 'weekly', weekdays: [1] }) })).recurrence, [
    'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO',
    'EXDATE;TZID=Asia/Kuala_Lumpur:20261215T090000',
  ]);
});
