const assert = require('node:assert/strict');
const { afterEach, mock, test } = require('node:test');
const logger = require('firebase-functions/logger');

Object.assign(process.env, { TELEGRAM_BOT_TOKEN: 'test-token', TELEGRAM_DAILY_TODO_CHAT_ID: '123' });
const { sendTelegramMessage, telegramText } = require('../lib/telegram.js');

afterEach(() => mock.restoreAll());

test('user text is shortened before escaping, without splitting entities or emoji', () => {
  assert.equal(telegramText('买菜 & <b>tea</b> 🛒', 100), '买菜 &amp; &lt;b&gt;tea&lt;/b&gt; 🛒');
  assert.equal(telegramText('&'.repeat(9), 5), '&amp;'.repeat(4) + '…');
  assert.equal(telegramText('abc🛒🛒', 5), 'abc…');
});

test('a message is attempted once and failures never leak the token', async () => {
  const logs = [];
  for (const level of ['info', 'warn', 'error']) mock.method(logger, level, (...args) => logs.push(args));
  const reply = (ok, body) => async () => ({ ok, json: async () => body });
  const send = mock.method(global, 'fetch', reply(true, { ok: true }));
  assert.equal(await sendTelegramMessage('<b>Hi</b>'), true);
  const [url, options] = send.mock.calls[0].arguments;
  assert.equal(url, 'https://api.telegram.org/bottest-token/sendMessage');
  const body = JSON.parse(options.body);
  assert.deepEqual([body.chat_id, body.text, body.parse_mode], ['123', '<b>Hi</b>', 'HTML']);

  for (const fail of [reply(false, { ok: false }), reply(true, { ok: false }),
    async (target) => { throw Error(`Secret URL: ${target}`); }]) {
    send.mock.mockImplementation(fail);
    const calls = send.mock.callCount();
    assert.equal(await sendTelegramMessage('x'), false);
    assert.equal(send.mock.callCount(), calls + 1);
  }
  assert.ok(!JSON.stringify(logs).includes('test-token'));
});

test('missing configuration sends nothing', async () => {
  const send = mock.method(global, 'fetch', async () => assert.fail('must not send'));
  mock.method(logger, 'error', () => {});
  process.env.TELEGRAM_DAILY_TODO_CHAT_ID = '';
  assert.equal(await sendTelegramMessage('x'), false);
  assert.equal(send.mock.callCount(), 0);
});
