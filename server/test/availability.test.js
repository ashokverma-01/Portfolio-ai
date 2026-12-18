const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createHealthCheck } = require('../src/health');

async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return 'http://127.0.0.1:' + server.address().port;
}

test('concurrent checks share a retry after a service restart and never cache an outage', async t => {
  const app = express();
  let requests = 0;
  app.get('/health', (req, res) => {
    requests++;
    if (requests === 1) return req.socket.destroy();
    if (requests === 3) return res.status(503).json({ service: 'contact', success: false });
    res.json({ service: 'contact', success: true });
  });
  const check = createHealthCheck({ contact: await listen(t, app) });
  const results = await Promise.all([check(), check(), check()]);
  assert.ok(results.every(result => result.contact === 'online'));
  assert.equal(requests, 2);
  assert.equal((await check()).contact, 'degraded');
  assert.equal((await check()).contact, 'online');
  assert.equal(requests, 4);
});

test('a stalled health response has a deadline and cannot hide a real outage', { timeout: 4000 }, async t => {
  const app = express();
  app.get('/health', (_req, res) => { res.write('{"success":'); });
  const check = createHealthCheck({ portfolio: await listen(t, app) }, 250);
  assert.equal((await check()).portfolio, 'offline');
});

test('admin verification checks the key without loading any inquiries', async t => {
  const original = process.env.ADMIN_API_KEY;
  t.after(() => {
    if (original === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = original;
  });
  process.env.ADMIN_API_KEY = 'local-test-only';
  const app = express();
  app.use('/contact', require('../../services/contact/src/routes/contact'));
  const url = await listen(t, app) + '/contact/verify';
  assert.equal((await fetch(url)).status, 401);
  const result = await fetch(url, { headers: { 'x-admin-key': 'local-test-only' } });
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { success: true, verified: true });
});

test('admin login retries an unavailable gateway but only accepts a verified response', async t => {
  const { verifyAdminKey } = require('../../admin/src/services/adminApi.js');
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/api/contact/verify');
    attempts++;
    if (attempts === 1) return Response.json({}, { status: 503, headers: { 'Retry-After': '1' } });
    if (attempts === 2) return Response.json({ success: true, verified: true });
    if (attempts === 3) return Response.json({ error: 'Invalid key' }, { status: 401 });
    return new Response('<html>Not the API</html>');
  });
  await verifyAdminKey('local-test-only');
  assert.equal(attempts, 2);
  await assert.rejects(verifyAdminKey('wrong'), { status: 401 });
  assert.equal(attempts, 3);
  await assert.rejects(verifyAdminKey('local-test-only'), /Unexpected sign-in response/);
  assert.equal(attempts, 4);
});
