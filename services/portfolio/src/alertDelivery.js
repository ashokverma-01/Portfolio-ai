const { randomBytes } = require('node:crypto');
const ChatTurn = require('./models/ChatTurn');
const whatsapp = require('./whatsapp');

const retryDelays = [30_000, 120_000, 600_000];
const maxAttempts = retryDelays.length + 1;
const leaseMs = 60_000;

// Reserve the initial attempt in the same write that saves the visitor message.
// A crashed process leaves a lease that a worker can recover after it expires.
function initialAlert(share, now = Date.now()) {
  return {
    alertKind: share ? 'conversation' : 'notice',
    alertKey: '3EB0' + randomBytes(9).toString('hex').toUpperCase(),
    alertAttempts: 1,
    alertStatus: 'sending',
    nextAlertAt: new Date(now + leaseMs)
  };
}

async function deliver(turn) {
  const share = turn.alertKind === 'conversation' && turn.source !== 'follow-up';
  const text = share ? `guest - ${turn.thread.slice(0, 8)}\n${turn.message}` : undefined;
  const guard = { _id: turn._id, alertAttempts: turn.alertAttempts, alertStatus: 'sending' };
  let id;
  try {
    id = await whatsapp.notifyOwner(text, turn.alertKey);
    if (!id) throw new Error('No WhatsApp acknowledgement');
  } catch {
    const delay = retryDelays[turn.alertAttempts - 1];
    const update = delay
      ? { $set: { alertStatus: 'retry', nextAlertAt: new Date(Date.now() + delay) } }
      : { $set: { alertStatus: 'failed' }, $unset: { nextAlertAt: 1 } };
    await ChatTurn.updateOne(guard, update);
    if (!delay) console.warn('[portfolio] WhatsApp attempts exhausted. Message retained in inbox.');
    return;
  }
  // Keep the WhatsApp quote mapping on the original record, even after a retry.
  const sent = { alertStatus: 'sent' };
  if (turn.source !== 'follow-up') sent.alertId = id;
  await ChatTurn.updateOne(guard, { $set: sent, $unset: { nextAlertAt: 1 } });
}

async function drainDue() {
  // Atomic claims keep overlapping workers from sending the same scheduled job.
  for (let i = 0; i < 10; i++) {
    const now = Date.now();
    const turn = await ChatTurn.findOneAndUpdate({
      nextAlertAt: { $lte: new Date(now) },
      alertStatus: { $in: ['retry', 'sending'] },
      alertAttempts: { $lt: maxAttempts }
    }, {
      $inc: { alertAttempts: 1 },
      $set: { alertStatus: 'sending', nextAlertAt: new Date(now + leaseMs) }
    }, { sort: { nextAlertAt: 1 }, returnDocument: 'after' });
    if (!turn) break;
    await deliver(turn);
  }
  await ChatTurn.updateMany({
    nextAlertAt: { $lte: new Date() }, alertStatus: 'sending', alertAttempts: maxAttempts
  }, { $set: { alertStatus: 'failed' }, $unset: { nextAlertAt: 1 } });
}

function startRetries() {
  async function run() {
    try { await drainDue(); }
    catch { console.warn('[portfolio] Could not process pending WhatsApp alerts.'); }
    setTimeout(run, 10_000).unref();
  }
  void run();
}

module.exports = { initialAlert, deliver, drainDue, startRetries };
