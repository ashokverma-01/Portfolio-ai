const test = require('node:test');
const assert = require('node:assert/strict');
const { sendViaSocket } = require('../src/whatsapp');

test('uses the linked account by default, or the explicit server number', async () => {
  const sent = [];
  const socket = {
    user: { id: '919000000000:12@s.whatsapp.net' },
    async sendMessage(...args) { sent.push(args); return { key: { id: 'test' } }; }
  };
  await sendViaSocket(socket);
  await sendViaSocket(socket, '+919000000001');
  await assert.rejects(sendViaSocket(socket, '123@g.us'));
  assert.deepEqual(sent, [
    ['919000000000@s.whatsapp.net', { text: 'New message in your portfolio inbox. Open Admin > Chat inbox.', linkPreview: null }],
    ['919000000001@s.whatsapp.net', { text: 'New message in your portfolio inbox. Open Admin > Chat inbox.', linkPreview: null }]
  ]);
  socket.sendMessage = async () => undefined;
  await assert.rejects(sendViaSocket(socket));
});
