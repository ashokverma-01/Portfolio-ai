const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');
const ChatTurn = require('../src/models/ChatTurn');
const whatsapp = require('../src/whatsapp');

async function setup(t) {
  const records = [];
  const alerts = [];
  t.mock.method(whatsapp, 'notifyOwner', async (text, key) => {
    assert.ok(key);
    alerts.push({ args: text === undefined ? [] : [text], stored: records.length });
    throw new Error('unpaired');
  });
  t.mock.method(ChatTurn, 'updateOne', async (guard, update) => {
    const record = records.find(row => row._id.equals(guard._id));
    if (!record || record.alertAttempts !== guard.alertAttempts || record.alertStatus !== guard.alertStatus) return;
    Object.assign(record, update.$set);
    for (const field of Object.keys(update.$unset || {})) record[field] = undefined;
  });
  t.mock.method(ChatTurn, 'create', async data => {
    const item = new ChatTurn(data);
    await item.validate();
    item.save = async () => item.validate();
    records.push(item);
    return item;
  });
  const app = express();
  app.use(express.json());
  // Give every isolated test server its own rate limit counters.
  delete require.cache[require.resolve('../src/routes/chat')];
  app.use('/chat', require('../src/routes/chat'));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/chat';
  const post = (body, cookie = '', path = '') => fetch(url + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body)
  });
  return { records, post, url, alerts };
}

test('older clients save questions with content-free alerts, never client-supplied replies or history', async t => {
  const { post, records, alerts } = await setup(t);
  assert.equal((await post({ message: ' ' })).status, 400);
  assert.equal(records.length, 0);
  const response = await post({ message: '  First  ', reply: 'fake', history: [{role:'user', content:'private'}] });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).saved, true);
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  await post({ message: 'Next' }, cookie.split(';')[0]);
  await post({ message: 'Another visitor' });
  assert.equal(records.length, 3);
  assert.deepEqual(alerts, [1, 2, 3].map(stored => ({ args: [], stored })));
  assert.ok(records.every(item => item.mode === 'human' && !item.reply));
  assert.equal(records[0].message, 'First');
  assert.ok(!records[0].reply);
  assert.doesNotMatch(JSON.stringify(records), /private|fake/);
  assert.equal(records[0].thread, records[1].thread);
  assert.notEqual(records[0].thread, records[2].thread);
});

test('only a submitted follow-up records contact details, approximate location and consent', async t => {
  const { post, records, alerts } = await setup(t);
  const lead = { name: ' Aman ', phone: '98765 43210', email: 'a@example.com', city: ' Jaipur ',
    consent: true, location: { lat: 26.91239, lng: 75.78736, shared: true } };
  const question = await post({ message: 'Hello', page: 'work', source: 'voice', lead, location: lead.location });
  const cookie = question.headers.get('set-cookie').split(';')[0];
  assert.equal(records[0].lead, undefined);
  assert.equal(records[0].source, 'voice');
  assert.equal(records[0].page, 'work');
  const saved = await post({ ...lead, page: 'contact', message: 'Need a quote' }, cookie, '/lead');
  assert.equal(saved.status, 201);
  assert.equal(records[1].thread, records[0].thread);
  assert.equal(records[1].lead.phone, '+919876543210');
  assert.equal(records[1].lead.city, 'Jaipur');
  assert.equal(records[1].lead.location.lat, 26.91);
  assert.equal(records[1].lead.location.lng, 75.79);
  assert.ok(records[1].lead.consentedAt instanceof Date);
  assert.equal(records[1].source, 'follow-up');
  assert.deepEqual(alerts[1], { args: [], stored: 2 });
  assert.doesNotMatch(await saved.text(), /Aman|98765|Jaipur/);
});

test('invalid contact, missing consent or unapproved coordinates cannot create a lead', async t => {
  const { post, records, alerts } = await setup(t);
  const base = { consent: true, email: 'contact@example.com', phone: '9876543210' };
  for (const input of [{ consent: false }, { email: '' }, { email: 'bad@example.com?bcc=x' },
    { phone: '123' }, { location: { lat: 1, lng: 2 } }, { location: { shared: true, lat: 91, lng: 3 } }]) {
    assert.equal((await post({ ...base, ...input }, '', '/lead')).status, 400);
  }
  assert.equal(records.length, 0);
  assert.equal(alerts.length, 0);
  assert.equal((await post(base, '', '/lead')).status, 201);
  assert.equal(records[0].lead.location, undefined);
  assert.equal(records[0].lead.name, undefined);
  assert.equal(records[0].lead.city, undefined);
});

test('follow-up requires both valid contacts before storage or WhatsApp notification', async t => {
  const { post, records, alerts } = await setup(t);
  const base = { consent: true, email: 'contact@example.com', phone: '9876543210' };
  for (const input of [
    { phone: undefined }, { email: undefined }, { phone: '   ' }, { email: '  ' },
    { phone: 'sadadadasdasdasdj' }, { phone: '98765a43210' }, { phone: '1234567890' },
    { phone: '+91987654321' }, { phone: '+999123456789' },
    { email: 'a@localhost' }, { email: '.hello@example.com' },
    { email: 'a..b@example.com' }, { email: 'me@-invalid.com' }, { email: 'hello@xyz.123' }
  ]) {
    const response = await post({ ...base, ...input }, '', '/lead');
    assert.equal(response.status, 400, JSON.stringify(input));
  }
  assert.equal(records.length, 0);
  assert.equal(alerts.length, 0);
});

test('Indian and international mobiles work with a valid email and no name or city', async t => {
  const { post, records } = await setup(t);
  for (const [phone, normalized] of [['+91 98765-43210', '+919876543210'], ['919876543210', '+919876543210'], ['+1 415 555 2671', '+14155552671']]) {
    const res = await post({ consent: true, phone, email: ' a.b+site@example.co.in ', name: '', city: '' }, '', '/lead');
    assert.equal(res.status, 201);
    assert.equal(records.at(-1).lead.phone, normalized);
    assert.equal(records.at(-1).lead.email, 'a.b+site@example.co.in');
  }
});

test('failed storage never triggers an alert or a success response', async t => {
  const { post, alerts } = await setup(t);
  ChatTurn.create.mock.mockImplementation(async () => { throw new Error('private db error'); });
  const response = await post({ message: 'Hello' });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).saved, false);
  assert.deepEqual(alerts, []);
});

test('chat inbox is restricted to the admin', async t => {
  process.env.ADMIN_API_KEY = 'test-only';
  const { url } = await setup(t);
  assert.equal((await fetch(url + '/inbox')).status, 401);
  assert.equal((await fetch(url + '/inbox?before=wrong', { headers: { 'x-admin-key': 'test-only' } })).status, 400);
});

test('only admins can reply to existing visitors and retries do not duplicate a team message', async t => {
  process.env.ADMIN_API_KEY = 'test-only';
  const { url, records, alerts } = await setup(t);
  const thread = 'a'.repeat(64);
  const input = { thread, requestId: '1'.repeat(32), message: '  Hello  ' };
  const headers = { 'x-admin-key': 'test-only', 'Content-Type': 'application/json' };
  const reply = body => fetch(url + '/inbox/reply', { method: 'POST', headers, body: JSON.stringify(body) });
  assert.equal((await fetch(url + '/inbox/reply', { method: 'POST' })).status, 401);
  assert.equal((await fetch(url + '/inbox/events?thread=' + thread)).status, 401);
  assert.equal((await fetch(url + '/inbox/events?thread=bad', { headers })).status, 400);
  t.mock.method(ChatTurn, 'exists', async filter => filter.thread === thread);
  for (const invalid of [{ thread: 'a' }, { thread: {} }, { requestId: 'bad' }, { message: '  ' },
    { message: 'a'.repeat(801) }, { message: 42 }]) {
    assert.equal((await reply({ ...input, ...invalid })).status, 400);
  }
  assert.equal((await reply({ ...input, thread: 'b'.repeat(64) })).status, 404);
  assert.equal(records.length, 0);
  const sent = await reply({ ...input, source: 'text', teamChannel: 'whatsapp', lead: {} });
  assert.equal(sent.status, 201);
  const { turn } = await sent.json();
  assert.equal(turn.thread, thread);
  assert.equal(turn.source, 'team');
  assert.equal(turn.teamChannel, 'admin');
  assert.equal(turn.message, 'Hello');
  assert.equal(turn.inboundId, undefined);
  assert.equal(records[0].lead, undefined);
  assert.equal(records[0].alertStatus, undefined);
  ChatTurn.create.mock.mockImplementation(async () => { throw Object.assign(new Error('duplicate'), { code: 11000 }); });
  t.mock.method(ChatTurn, 'findOne', filter => ({ lean: async () => records.find(row =>
    row.inboundId === filter.inboundId && row.thread === filter.thread) }));
  const retry = await reply(input);
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).turn._id, turn._id);
  assert.equal((await reply({ ...input, message: 'Changed' })).status, 409);
  assert.equal(records.length, 1);
  assert.deepEqual(alerts, []);
});

test('numbered inbox pages count distinct visitors after filtering and fetch contacts only for that page', async t => {
  process.env.ADMIN_API_KEY = 'test-only';
  const { url } = await setup(t);
  const inbox = query => fetch(url + '/inbox?' + query, { headers: { 'x-admin-key': 'test-only' } });
  for (const query of ['page=1', 'view=threads&page=2&before=' + 'a'.repeat(24),
    'view=threads&page=1&thread=' + 'b'.repeat(64), ...['0', '-1', '1.5', '1&page=2', '1000000000', ''].map(page => 'view=threads&page=' + page)]) {
    assert.equal((await inbox(query)).status, 400, query);
  }
  const thread = 'c'.repeat(64);
  const calls = [];
  t.mock.method(ChatTurn, 'aggregate', async pipeline => {
    calls.push(pipeline);
    return calls.length === 1 ? [{ rows: [{ thread }], totals: [{ count: 6 }] }] : [];
  });
  const data = await (await inbox('view=threads&leads=1&page=2')).json();
  assert.deepEqual(data, { success: true, messages: [{ thread }], contacts: {}, total: 6, page: 2, pageSize: 5, more: false });
  const [pipeline, contacts] = calls;
  assert.equal(pipeline[1].$group._id, '$thread');
  assert.deepEqual(pipeline[2].$match, { hasLead: true });
  assert.deepEqual(pipeline[3].$sort, { createdAt: -1, latest: -1 });
  assert.deepEqual(pipeline[4].$facet.totals, [{ $count: 'count' }]);
  assert.deepEqual(pipeline[4].$facet.rows.slice(0, 2), [{ $skip: 5 }, { $limit: 5 }]);
  assert.deepEqual(contacts[0].$match.thread.$in, [thread]);
  ChatTurn.aggregate.mock.mockImplementation(async () => [{ rows: [], totals: [] }]);
  const empty = await (await inbox('view=threads&page=1')).json();
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.messages, []);
});

test('presence is admin-only and visitor updates use the chat cookie, never a supplied thread', async t => {
  process.env.ADMIN_API_KEY = 'test-only';
  const { url, post, alerts, records } = await setup(t);
  const { threadFor } = require('../src/chatStorage');
  const LastSeen = require('mongoose').model('ChatLastSeen');
  const cookie = 'portfolio_chat=' + 'b'.repeat(64);
  const thread = threadFor({ headers: { cookie } });
  const event = { thread: 'd'.repeat(64), tab: 'a'.repeat(32), sequence: 1, state: 'online', page: 'work', typing: true };
  const endpoint = url + '/inbox/presence?threads=';
  assert.equal((await fetch(endpoint + thread)).status, 401);
  const headers = { 'x-admin-key': 'test-only' };
  assert.equal((await fetch(endpoint + 'malformed', { headers })).status, 400);
  assert.equal((await post(event, '', '/presence')).status, 204);
  for (const bad of [{ state: 'fake' }, { page: 'private/url' }, { typing: 'draft' }, { tab: {} }, { sequence: -1 }]) {
    assert.equal((await post({ ...event, ...bad }, cookie, '/presence')).status, 400);
  }
  const seen = [];
  t.mock.method(ChatTurn, 'exists', async filter => filter.thread === thread);
  t.mock.method(LastSeen, 'updateOne', async (filter, change) => seen.push([filter, change]));
  assert.equal((await post(event, cookie, '/presence')).status, 200);
  await post({ ...event, sequence: 3, state: 'closed' }, cookie, '/presence');
  await post({ ...event, sequence: 2 }, cookie, '/presence');
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[0][0], { _id: thread });
  assert.deepEqual(Object.keys(seen[0][1].$max), ['lastSeen']);
  t.mock.method(LastSeen, 'find', () => ({ lean: async () => [] }));
  const response = await fetch(endpoint + thread, { headers });
  const reader = response.body.getReader();
  const { value } = await reader.read();
  await reader.cancel();
  assert.equal(JSON.parse(new TextDecoder().decode(value).split('\n')[0].slice(6)).state, 'offline');
  assert.equal(alerts.length, 0);
  assert.equal(records.length, 0);
});

test('active chat tabs take precedence over away tabs, with separate typing and connection timeouts', () => {
  const { snapshot } = require('../src/presence');
  const guest = { tabs: new Map(), lastSeen: 1000 };
  guest.tabs.set('main', { state: 'online', at: 1000, typingUntil: 5000, page: 'work' });
  guest.tabs.set('other', { state: 'away', at: 2000, typingUntil: 0, page: 'contact' });
  assert.deepEqual(snapshot(guest, 3000), { state: 'online', page: 'work', typing: true });
  assert.equal(snapshot(guest, 5000).typing, false);
  assert.equal(snapshot(guest, 15999).state, 'online');
  assert.deepEqual(snapshot(guest, 16000), { state: 'offline', lastSeen: 1000 });
  guest.tabs.set('other', { state: 'away', at: 17000, typingUntil: 0 });
  assert.deepEqual(snapshot(guest, 17001), { state: 'away', lastSeen: 1000 });
  assert.deepEqual(snapshot(guest, 20000), { state: 'offline', lastSeen: 1000 });
});

test('an expired typing signal cannot override the current tab or revive a closed guest', () => {
  const { snapshot } = require('../src/presence');
  const guest = { tabs: new Map(), lastSeen: 4500 };
  guest.tabs.set('old', { state: 'online', at: 1000, typingUntil: 4000, page: 'home' });
  guest.tabs.set('current', { state: 'online', at: 3200, typingUntil: 0, page: 'blog' });
  assert.equal(snapshot(guest, 3500).page, 'home');
  assert.deepEqual(snapshot(guest, 4000), { state: 'online', page: 'blog', typing: false });
  guest.tabs.set('old', { state: 'closed', at: 4400, typingUntil: 6000 });
  guest.tabs.delete('current');
  assert.deepEqual(snapshot(guest, 4500), { state: 'offline', lastSeen: 4500 });
});

test('admin visitor pages group before applying the timestamp and ID cursor, including leads', async t => {
  process.env.ADMIN_API_KEY = 'test-only';
  const { url } = await setup(t);
  const before = '1234567890abcdef12345678';
  const cursor = { _id: before, createdAt: new Date() };
  const thread = 'a'.repeat(64);
  const calls = [];
  t.mock.method(ChatTurn, 'findById', () => ({ select: () => ({ lean: async () => cursor }) }));
  t.mock.method(ChatTurn, 'aggregate', async pipeline => {
    calls.push(pipeline);
    return calls.length === 1 ? [{ thread, count: 32, message: 'Hello' }] : [{ _id: thread, lead: { name: 'Aman' } }];
  });
  const endpoint = url + '/inbox?view=threads&leads=1&before=' + before;
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal(calls.length, 0);
  const result = await fetch(endpoint, { headers: { 'x-admin-key': 'test-only' } });
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.contacts[thread].name, 'Aman');
  assert.equal(data.messages[0].count, 32);
  const [pipeline] = calls;
  assert.deepEqual(pipeline[0].$sort, { createdAt: -1, _id: -1 });
  assert.equal(pipeline[1].$group._id, '$thread');
  assert.equal(pipeline[2].$match.hasLead, true);
  assert.deepEqual(pipeline[3].$match.$or, [
    { createdAt: { $lt: cursor.createdAt } },
    { createdAt: cursor.createdAt, latest: { $lt: before } }
  ]);
  assert.deepEqual(pipeline[4].$sort, { createdAt: -1, latest: -1 });
});

test('first and subsequent team messages use separate reply IDs and never generate bot replies', async t => {
  const { post, records } = await setup(t);
  const alerts = [];
  whatsapp.notifyOwner.mock.mockImplementation(async text => {
    alerts.push(text);
    return 'alert-' + alerts.length;
  });
  let cookie = '';
  for (const message of ['Hi', 'What do you build?', 'Thanks']) {
    const response = await post({ message, action: 'human', reply: 'fake' }, cookie);
    cookie ||= response.headers.get('set-cookie').split(';')[0];
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { success: true, saved: true, mode: 'human', reply: null });
    assert.equal(records.at(-1).thread, records[0].thread);
    assert.equal(records.at(-1).alertId, 'alert-' + records.length);
    assert.equal(alerts.at(-1), 'guest - ' + records[0].thread.slice(0, 8) + '\n' + message);
  }
  assert.equal((await post({ message: 'Back to bot', action: 'resume' }, cookie)).status, 409);
  assert.equal(alerts.length, 3);
  assert.equal(records.length, 3);
});

test('WhatsApp outage still leaves the message in the team inbox', async t => {
  const { post, records } = await setup(t);
  const response = await post({ message: 'Hi', action: 'human' });
  assert.equal((await response.json()).saved, true);
  assert.equal(records[0].mode, 'human');
  assert.ok(!records[0].reply);
  assert.equal(records[0].alertStatus, 'retry');
  assert.equal(records[0].alertAttempts, 1);
  assert.ok(records[0].nextAlertAt > new Date());
});
