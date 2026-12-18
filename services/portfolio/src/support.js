const { EventEmitter } = require('node:events');
const ChatTurn = require('./models/ChatTurn');
const { threadFor } = require('./chatStorage');

const events = new EventEmitter();

function changed(thread) {
  events.emit(thread);
}

async function receiveReply({ quote, id, text }) {
  const original = await ChatTurn.findOne({ alertId: quote }).select('thread').lean();
  if (!original) return;
  const { thread } = original;
  if (await ChatTurn.exists({ thread, resumed: true, _id: { $gt: original._id } })) return;
  const result = await ChatTurn.updateOne({ inboundId: id }, {
    $setOnInsert: { thread, source: 'team', teamChannel: 'whatsapp', mode: 'human', message: text }
  }, { upsert: true });
  if (result.upsertedCount) changed(thread);
}

const validThread = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

async function adminReply(req, res, next) {
  const { thread, requestId, message } = req.body || {};
  if (!validThread(thread) || typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId)) {
    return res.status(400).json({ error: 'Invalid conversation or request ID.' });
  }
  const text = typeof message === 'string' ? message.trim() : '';
  if (!text || text.length > 800) {
    return res.status(400).json({ error: 'Enter a reply of up to 800 characters.' });
  }
  try {
    if (!await ChatTurn.exists({ thread, source: { $ne: 'team' } })) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    // Reuse the unique inbound ID index so a retry after a lost response is safe.
    const inboundId = 'admin:' + thread + ':' + requestId;
    let turn;
    let created = true;
    try {
      turn = await ChatTurn.create({ inboundId, thread, source: 'team', teamChannel: 'admin', mode: 'human', message: text });
    } catch (err) {
      if (err.code !== 11000) throw err;
      turn = await ChatTurn.findOne({ inboundId, thread }).lean();
      if (!turn) throw err;
      if (turn.message !== text) return res.status(409).json({ error: 'Reply ID already used.' });
      created = false;
    }
    if (created) changed(thread);
    const { _id, source, teamChannel, mode, createdAt } = turn;
    return res.status(created ? 201 : 200).json({
      success: true, turn: { _id, thread, source, teamChannel, mode, message: text, createdAt }
    });
  } catch (error) { next(error); }
}

async function history(req, res, next) {
  const thread = threadFor(req);
  if (!thread) return res.json({ turns: [], human: true });
  try {
    const turns = await ChatTurn.find({ thread, source: { $ne: 'follow-up' } })
      .sort({ createdAt: -1, _id: -1 }).limit(60).select('source mode message reply createdAt').lean();
    return res.json({ guest: thread.slice(0, 8), human: true, turns: turns.reverse() });
  } catch (error) { next(error); }
}

// Only signal that this session changed. History is fetched with the HttpOnly cookie.
function listen(req, res) {
  const thread = threadFor(req);
  if (!thread) return res.sendStatus(204);
  subscribe(thread, res);
}

function listenAdmin(req, res) {
  if (!validThread(req.query.thread)) return res.sendStatus(400);
  subscribe(req.query.thread, res);
}

function subscribe(thread, res) {
  res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no', 'Cache-Control': 'no-cache, no-transform' });
  const refresh = () => res.write('data: refresh\n\n');
  events.on(thread, refresh);
  refresh();
  const timer = setInterval(() => res.write(': keepalive\n\n'), 8000);
  res.on('close', () => {
    clearInterval(timer);
    events.off(thread, refresh);
  });
}

module.exports = { receiveReply, history, listen, listenAdmin, adminReply, changed };
