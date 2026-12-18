const test = require('node:test');
const assert = require('node:assert/strict');
const { initialAlert, deliver, drainDue } = require('../src/alertDelivery');
const ChatTurn = require('../src/models/ChatTurn');
const whatsapp = require('../src/whatsapp');

function setup(t, share = true) {
  const row = new ChatTurn({
    message: 'Private text', thread: 'a'.repeat(64),
    source: share ? 'text' : 'follow-up', ...initialAlert(share)
  });
  t.mock.method(ChatTurn, 'updateOne', async (filter, update) => {
    assert.equal(filter._id, row._id);
    assert.equal(filter.alertAttempts, row.alertAttempts);
    assert.equal(filter.alertStatus, 'sending');
    Object.assign(row, update.$set);
    if (update.$unset?.nextAlertAt) row.nextAlertAt = undefined;
  });
  t.mock.method(ChatTurn, 'findOneAndUpdate', async (filter, update) => {
    if (!row.nextAlertAt || row.nextAlertAt > filter.nextAlertAt.$lte ||
        row.alertAttempts >= filter.alertAttempts.$lt) return null;
    row.alertAttempts += update.$inc.alertAttempts;
    Object.assign(row, update.$set);
    return row;
  });
  t.mock.method(ChatTurn, 'updateMany', async () => {});
  return row;
}

test('a failed alert retries on the original turn and stores the confirmed reply ID', async t => {
  const row = setup(t);
  const calls = [];
  t.mock.method(whatsapp, 'notifyOwner', async (...args) => {
    calls.push(args);
    if (calls.length === 1) throw new Error('offline');
    return 'quote-id';
  });
  await deliver(row);
  assert.equal(row.alertStatus, 'retry');
  await drainDue();
  assert.equal(calls.length, 1);
  row.nextAlertAt = new Date(0);
  await Promise.all([drainDue(), drainDue()]);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], calls[1]);
  assert.ok(calls[0][1]);
  assert.equal(row.alertId, 'quote-id');
  assert.equal(row.alertStatus, 'sent');
  assert.equal(row.nextAlertAt, undefined);
});

test('follow-up retries never include visitor text and stop after three retries', async t => {
  const row = setup(t, false);
  const calls = [];
  t.mock.method(whatsapp, 'notifyOwner', async text => { calls.push(text); throw new Error('offline'); });
  await deliver(row);
  for (const delay of [30000, 120000, 600000]) {
    assert.equal(row.alertStatus, 'retry');
    assert.ok(Math.abs(row.nextAlertAt.getTime() - Date.now() - delay) < 2000);
    row.nextAlertAt = new Date(0);
    await drainDue();
  }
  await drainDue();
  assert.equal(row.alertStatus, 'failed');
  assert.equal(row.nextAlertAt, undefined);
  assert.deepEqual(calls, Array(4).fill(undefined));
});
