const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, answer } = require('../src/localChat');
const { readOwnerReply } = require('../src/whatsapp');
const { receiveReply } = require('../src/support');
const ChatTurn = require('../src/models/ChatTurn');

test('new and returning guests always see team chat without simulated greetings', async t => {
  const { history } = require('../src/support');
  const rows = [{ message: 'hi' }, { message: 'hi' }];
  t.mock.method(ChatTurn, 'find', () => ({
    sort() { return this; }, limit() { return this; }, select() { return this; },
    lean: async () => [...rows]
  }));
  const read = () => history({ headers: { cookie: 'portfolio_chat=' + 'a'.repeat(64) } },
    { json: data => data }, error => { throw error; });
  const result = await read();
  assert.match(result.guest, /^[a-f0-9]{8}$/);
  assert.equal(result.human, true);
  assert.equal(result.welcome, undefined);
  assert.deepEqual(await history({ headers: {} }, { json: data => data }), { turns: [], human: true });
  assert.deepEqual(result.turns, [{ message: 'hi' }, { message: 'hi' }]);
  rows.unshift({ message: 'hi', mode: 'human' });
  assert.equal((await read()).welcome, undefined);
  rows[0] = { message: 'Hi', mode: 'auto', reply: 'Hello' };
  assert.equal((await read()).human, true);
  assert.equal((await read()).welcome, undefined);
});

test('quoted replies are scoped to the original visitor and ignored after resuming the bot', async t => {
  const writes = [];
  t.mock.method(ChatTurn, 'findOne', ({ alertId }) => ({
    select: () => ({ lean: async () => alertId === 'unknown' ? null : { thread: 'guest-' + alertId, _id: 'original' } })
  }));
  t.mock.method(ChatTurn, 'exists', async filter => filter.thread === 'guest-closed');
  t.mock.method(ChatTurn, 'updateOne', async (filter, update) => {
    writes.push([filter.inboundId, update.$setOnInsert.thread]);
    return { upsertedCount: 1 };
  });
  for (const quote of ['unknown', 'a', 'closed', 'b']) {
    await receiveReply({ quote, id: 'msg-' + quote, text: 'Hi' });
  }
  assert.deepEqual(writes, [['msg-a', 'guest-a'], ['msg-b', 'guest-b']]);
});

test('live events wake only the guest whose quoted alert received a team reply', async t => {
  const { listen } = require('../src/support');
  const { threadFor } = require('../src/chatStorage');
  const { EventEmitter } = require('node:events');
  function subscribe(token) {
    const req = { headers: { cookie: 'portfolio_chat=' + token.repeat(64) } };
    const data = [];
    const res = Object.assign(new EventEmitter(), { set() {}, write: chunk => data.push(chunk) });
    t.after(() => res.emit('close'));
    listen(req, res);
    return { thread: threadFor(req), data, res };
  }
  const visitor = subscribe('a');
  const other = subscribe('b');
  t.mock.method(ChatTurn, 'findOne', () => ({
    select: () => ({ lean: async () => ({ thread: visitor.thread, _id: 'original' }) })
  }));
  t.mock.method(ChatTurn, 'exists', async () => false);
  t.mock.method(ChatTurn, 'updateOne', async () => ({ upsertedCount: 1 }));
  await receiveReply({ quote: 'original', id: 'first', text: 'Hello there' });
  assert.deepEqual(visitor.data, ['data: refresh\n\n', 'data: refresh\n\n']);
  assert.deepEqual(other.data, ['data: refresh\n\n']);
  visitor.res.emit('close');
  await receiveReply({ quote: 'original', id: 'second', text: 'Hi' });
  assert.equal(visitor.data.length, 2);
});

test('greets only standalone greetings and recognises human requests', () => {
  for (const text of ['Hi!', 'नमस्ते', 'Thanks bro', 'Hello']) assert.equal(classify(text).mode, 'auto');
  for (const text of ['Developer se baat karni hai', 'Talk to a human', 'टीम से बात करनी है']) {
    assert.equal(classify(text).mode, 'human');
  }
  assert.equal(classify('Hi, what services do you offer?').mode, 'ai');
});

test('only the owner replying to a quoted message can reach the bridge', () => {
  const me = { id: '919000000000:1@s.whatsapp.net', lid: '111:1@lid' };
  const key = { remoteJid: '111@lid', fromMe: true, id: 'reply1' };
  const message = { extendedTextMessage: { text: 'Hello', contextInfo: { stanzaId: 'alert1' } } };
  assert.equal(readOwnerReply({ key, message }, me).quote, 'alert1');
  assert.equal(readOwnerReply({ key, message: { conversation: 'private' } }, me), null);
  assert.equal(readOwnerReply({ key: { ...key, fromMe: false }, message }, me), null);
  assert.equal(readOwnerReply({ key: { ...key, remoteJid: '2@g.us' }, message }, me), null);
  assert.equal(readOwnerReply({ key: { ...key, fromMe: false, remoteJid: '918000000000@s.whatsapp.net' }, message }, me, '918000000000').text, 'Hello');
});

test('local model retrieves project facts without network access', async () => {
  assert.match(await answer('Show selected work'), /Interior Design Studio ERP/i);
  assert.match(await answer('What do you build?'), /ERPNext/);
  assert.match(await answer('आप कौन सी सेवाएं देते हैं?'), /ERPNext/);
  assert.match(await answer('How do I get in touch?'), /hello@studio.dev/);
});
