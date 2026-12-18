const { EventEmitter } = require('node:events');
const mongoose = require('mongoose');
const ChatTurn = require('./models/ChatTurn');
const { threadFor } = require('./chatStorage');
const { typingLeaseMs, onlineLeaseMs, awayGraceMs } = require('../../../shared/chatPresence.mjs');

// Only the last active time survives a restart. Tab IDs, page and typing are transient.
const LastSeen = mongoose.model('ChatLastSeen', new mongoose.Schema({
  _id: String, lastSeen: Date
}, { versionKey: false }));
const guests = new Map();
const changes = new EventEmitter();
const sequenceRetentionMs = 30000;

function snapshot(guest, now) {
  let active;
  let away = false;
  for (const tab of guest.tabs.values()) {
    if (now - tab.at >= onlineLeaseMs) continue;
    if (tab.state === 'away' && now - tab.at < awayGraceMs) away = true;
    if (tab.state !== 'online') continue;
    const typing = tab.typingUntil > now;
    if (!active || (typing && !active.typing) ||
        (typing === active.typing && tab.at > active.at)) active = { ...tab, typing };
  }
  if (active) return { state: 'online', page: active.page, typing: active.typing };
  return { state: away ? 'away' : 'offline', lastSeen: guest.lastSeen };
}

function publish(thread, guest, now, renewTyping = false) {
  const status = snapshot(guest, now);
  const key = JSON.stringify(status);
  if (guest.key === key && !(renewTyping && status.typing)) return;
  guest.key = key;
  changes.emit(thread, status);
}

setInterval(() => {
  const now = Date.now();
  for (const [thread, guest] of guests) {
    for (const [id, tab] of guest.tabs) {
      if (now - tab.at >= sequenceRetentionMs) guest.tabs.delete(id);
    }
    publish(thread, guest, now);
    if (!guest.tabs.size) guests.delete(thread);
  }
}, 1000).unref();

async function update(req, res, next) {
  const thread = threadFor(req);
  if (!thread) return res.sendStatus(204);
  const { tab, sequence, state, page, typing } = req.body || {};
  if (typeof tab !== 'string' || !/^[a-f0-9]{32}$/.test(tab) ||
      !Number.isSafeInteger(sequence) || sequence < 1 || typeof typing !== 'boolean' ||
      !['online', 'away', 'closed'].includes(state) ||
      !['home', 'work', 'blog', 'contact'].includes(page)) return res.sendStatus(400);
  try {
    if (!guests.has(thread) && !await ChatTurn.exists({ thread })) return res.sendStatus(204);
    const now = Date.now();
    const guest = guests.get(thread) || { tabs: new Map(), lastSeen: null };
    const previous = guest.tabs.get(tab);
    if (previous && sequence <= previous.sequence) return res.sendStatus(200);
    if (!previous && guest.tabs.size >= 32) return res.sendStatus(429);
    // Keep closed tab sequence numbers briefly to suppress late heartbeats.
    guest.tabs.set(tab, {
      sequence, state, page,
      at: state === 'away' && previous?.state === 'away' ? previous.at : now,
      typingUntil: state === 'online' && typing ? now + typingLeaseMs : 0
    });
    guests.set(thread, guest);
    const seen = state === 'online' || previous?.state === 'online';
    if (seen) guest.lastSeen = now;
    publish(thread, guest, now, state === 'online' && typing);
    if (seen && (state !== 'online' || now - (guest.savedAt || 0) >= 10000)) {
      await LastSeen.updateOne({ _id: thread }, { $max: { lastSeen: new Date(now) } }, { upsert: true });
      guest.savedAt = now;
    }
    return res.sendStatus(200);
  } catch (error) { next(error); }
}

async function listen(req, res, next) {
  const threads = typeof req.query.threads === 'string' ? req.query.threads.split(',') : [];
  if (!threads.length || threads.length > 5 || threads.some(id => !/^[a-f0-9]{64}$/.test(id))) {
    return res.sendStatus(400);
  }
  try {
    const saved = await LastSeen.find({ _id: { $in: threads } }).lean();
    if (res.destroyed) return;
    const times = new Map(saved.map(row => [row._id, row.lastSeen.getTime()]));
    res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no', 'Cache-Control': 'no-cache, no-transform' });
    const listeners = new Map();
    for (const thread of new Set(threads)) {
      const send = status => {
        const lastSeen = status.state === 'online' ? undefined : status.lastSeen ?? times.get(thread);
        res.write('data: ' + JSON.stringify({ thread, ...status, lastSeen }) + '\n\n');
      };
      listeners.set(thread, send);
      changes.on(thread, send);
      const guest = guests.get(thread);
      send(guest ? snapshot(guest, Date.now()) : { state: 'offline' });
    }
    const timer = setInterval(() => res.write(': keepalive\n\n'), 8000);
    res.on('close', () => {
      clearInterval(timer);
      for (const [thread, send] of listeners) changes.off(thread, send);
    });
  } catch (error) { next(error); }
}

module.exports = { update, listen, snapshot };
