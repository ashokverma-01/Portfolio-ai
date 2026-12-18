const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const whatsapp = require('../src/whatsapp');

test('WhatsApp pairing requires admin auth and switches only after a confirmed successful logout', async t => {
  const key = 'admin-test-only';
  const previousKey = process.env.ADMIN_API_KEY;
  process.env.ADMIN_API_KEY = key;
  t.after(() => {
    if (previousKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = previousKey;
  });
  const calls = [];
  let state = 'connected';
  t.mock.method(whatsapp, 'status', async () => ({ state }));
  t.mock.method(whatsapp, 'logout', async id => {
    if (id !== 'current') throw Object.assign(new Error('stale'), { status: 409 });
    calls.push('logout');
    state = 'unlinked';
  });
  t.mock.method(whatsapp, 'startPairing', async () => { calls.push('pair'); state = 'pairing'; });
  t.mock.method(whatsapp, 'cancelPairing', () => { calls.push('cancel'); state = 'unlinked'; });
  const app = express();
  app.use(express.json(), require('../src/routes/whatsapp'));
  app.use((error, req, res, next) => res.sendStatus(error.status || 500));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const request = (path, body, admin = true) => fetch('http://127.0.0.1:' + server.address().port + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(admin && { 'x-admin-key': key }) },
    body: JSON.stringify(body)
  });
  assert.equal((await request('/', undefined, false)).status, 401);
  for (const path of ['/connect', '/cancel', '/logout']) {
    assert.equal((await request(path, {}, false)).status, 401);
  }
  const status = await request('/');
  assert.match(status.headers.get('cache-control'), /no-store/);
  assert.equal((await status.json()).state, 'connected');
  assert.equal((await request('/logout', { changeNumber: true })).status, 400);
  assert.equal((await request('/logout', { confirm: true, changeNumber: true, linkId: 'stale' })).status, 409);
  assert.deepEqual(calls, []);
  const change = await request('/logout', { confirm: true, linkId: 'current', changeNumber: true });
  assert.equal((await change.json()).state, 'pairing');
  assert.deepEqual(calls, ['logout', 'pair']);
  assert.equal((await (await request('/cancel', {})).json()).state, 'unlinked');
  await request('/connect', {});
  assert.deepEqual(calls, ['logout', 'pair', 'cancel', 'pair']);
});
