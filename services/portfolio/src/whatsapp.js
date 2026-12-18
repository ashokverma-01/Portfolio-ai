const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { homedir } = require('node:os');

const directory = path.join(homedir(), '.av-portfolio', 'whatsapp');
const dbPath = path.join(directory, 'session.db');
let client;
let revoked = false;
let pairing;
let pairingError = false;
let signingOut = false;

function normalized(jid = '') {
  return jid.replace(/:\d+@/, '@');
}

function readOwnerReply(event, me, to = '') {
  const { key, message } = event;
  if (!key?.id || !me?.id || !/@(s\.whatsapp\.net|lid)$/.test(key.remoteJid)) return null;
  const account = normalized(me.id);
  const recipient = to ? to.replace(/^\+/, '') + '@s.whatsapp.net' : account;
  const self = account === recipient;
  if (key.fromMe !== self) return null;
  const possible = [normalized(key.remoteJid), normalized(key.remoteJidAlt || '')];
  if (!possible.includes(recipient) && !(self && me.lid && possible.includes(normalized(me.lid)))) return null;
  const reply = message?.extendedTextMessage;
  const quote = reply?.contextInfo?.stanzaId;
  const text = reply?.text?.trim();
  if (typeof quote !== 'string' || !quote || !text || text.length > 4000) return null;
  return { quote, id: key.id, text };
}

async function openClient(showQr, file = dbPath) {
  if (!showQr && !fs.existsSync(dbPath)) throw new Error('Link WhatsApp first');
  const { makeWASocket, useSqliteAuthState, DEFAULT_CONNECTION_CONFIG } = await import('baileys');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const auth = await useSqliteAuthState({ dbPath: file, driver: 'node:sqlite' });
  try {
    if (!showQr && !auth.state.creds.me?.id) throw new Error('Incomplete pairing');
    const logger = DEFAULT_CONNECTION_CONFIG.logger.child({});
    logger.level = 'silent';
    const socket = makeWASocket({
      auth: auth.state, logger, autoConnect: false, ...(showQr ? { reconnect: false } : {}),
      syncFullHistory: false, shouldSyncHistoryMessage: () => false,
      markOnlineOnConnect: false, connectTimeoutMs: 8000, defaultQueryTimeoutMs: 8000
    });
    socket.ev.on('creds.update', () => auth.saveCreds().catch(() => {
      console.error('[portfolio] WhatsApp session could not be saved.');
    }));
    socket.ev.on('connection.update', ({ qr, lastDisconnect, connection }) => {
      if (!showQr && connection === 'close' && lastDisconnect?.error?.output?.statusCode === 401) revoked = true;
      if (!qr) return;
      if (showQr) showQr(qr);
      else {
        revoked = true;
        void socket.disconnect();
      }
    });
    if (!showQr) {
      const { receiveReply } = require('./support');
      socket.ev.on('messages.upsert', ({ messages }) => {
        for (const message of messages) {
          const reply = readOwnerReply(message, socket.user, process.env.WHATSAPP_TO?.trim());
          if (reply) void receiveReply(reply).catch(() => console.warn('[portfolio] Could not save team reply.'));
        }
      });
    }
    return { socket, auth, linkId: randomUUID() };
  } catch (error) {
    auth.close();
    throw error;
  }
}

async function linkAccount(showQr, signal, file) {
  const { DisconnectReason } = await import('baileys');
  const { socket, auth } = await openClient(showQr, file);
  const cancel = () => { void socket.disconnect(); };
  signal?.addEventListener('abort', cancel);
  try {
    signal?.throwIfAborted();
    try {
      await socket.connect();
    } catch (error) {
      // WhatsApp requests a new connection after the phone accepts the QR.
      if (error.output?.statusCode !== DisconnectReason.restartRequired) throw error;
      signal?.throwIfAborted();
      await socket.connect();
    }
    await auth.saveCreds();
  } finally {
    signal?.removeEventListener('abort', cancel);
    try { await socket.destroy(); } finally { auth.close(); }
  }
}

async function sendViaSocket(socket, to = '', supportText, messageId) {
  const { jidNormalizedUser } = await import('baileys');
  if (to && !/^\+?[1-9]\d{7,14}$/.test(to)) throw new Error('Invalid WHATSAPP_TO');
  const owner = to ? to.replace(/^\+/, '') + '@s.whatsapp.net' : jidNormalizedUser(socket.user?.id);
  if (!owner) throw new Error('Missing account');
  const payload = {
    text: supportText || 'New message in your portfolio inbox. Open Admin > Chat inbox.',
    linkPreview: null
  };
  const sent = messageId
    ? await socket.sendMessage(owner, payload, { messageId })
    : await socket.sendMessage(owner, payload);
  if (!sent?.key?.id) throw new Error('Send unconfirmed');
  return sent.key.id;
}

async function connect() {
  if (revoked || pairing || signingOut) throw new Error('WhatsApp is not linked');
  // One reusable socket. connect() shares an in-flight login and reopens a closed socket.
  client ??= openClient().catch(error => { client = undefined; throw error; });
  const { socket } = await client;
  const deadline = AbortSignal.timeout(11000);
  const timeout = new Promise((_, reject) => {
    deadline.addEventListener('abort', () => reject(deadline.reason), { once: true });
  });
  await Promise.race([socket.connect(), timeout]);
  deadline.throwIfAborted();
  return { socket, timeout };
}

async function notifyOwner(supportText, messageId) {
  const { socket, timeout } = await connect();
  return Promise.race([sendViaSocket(socket, process.env.WHATSAPP_TO?.trim(), supportText, messageId), timeout]);
}

function startListening() {
  if (fs.existsSync(dbPath)) void connect().catch(() => console.warn('[portfolio] WhatsApp listener unavailable.'));
}

async function status() {
  const active = await client?.catch(() => null);
  const socket = active?.socket;
  const state = socket?.getStatus();
  const connected = !revoked && state === 'open';
  const mask = value => value ? '•••• ' + value.slice(-4) : null;
  const recipient = process.env.WHATSAPP_TO?.trim();
  return {
    state: signingOut ? 'disconnecting' : pairing ? 'pairing' : connected ? 'connected' : revoked ? 'unlinked' :
      active ? (state === 'connecting' || state === 'reconnecting' ? 'connecting' : 'offline') :
      pairingError ? 'failed' : 'unlinked',
    account: connected ? mask(normalized(socket.user?.id).split('@')[0]) : null,
    linkId: connected ? active.linkId : null,
    recipient: mask(recipient),
    qr: pairing?.qr || null,
    expiresAt: pairing?.expiresAt || null
  };
}

async function startPairing() {
  const active = await client?.catch(() => null);
  if (pairing || signingOut) return;
  if (active && !revoked) {
    // A temporary outage should never replace an existing account.
    if (active.socket.getStatus() !== 'open') void connect().catch(() => {});
    return;
  }
  const controller = new AbortController();
  const job = { controller, expiresAt: Date.now() + 120000 };
  pairing = job;
  pairingError = false;
  const timer = setTimeout(() => controller.abort(), 120000);
  timer.unref();
  // Keep unscanned credentials separate from the active session.
  const file = path.join(directory, 'pair-' + randomUUID() + '.db');
  async function run() {
    if (active) {
      await active.socket.destroy();
      active.auth.close();
      client = undefined;
    }
    controller.signal.throwIfAborted();
    await linkAccount(code => {
      job.code = code;
      job.qr = null;
      require('qrcode').toDataURL(code, { margin: 4, width: 360 })
        .then(image => {
          if (job.code === code && !controller.signal.aborted) job.qr = image;
        }).catch(() => controller.abort());
    }, controller.signal, file);
    controller.signal.throwIfAborted();
    job.qr = null;
    job.code = null;
    // Do not forward queued visitor messages to a newly linked account.
    await require('./models/ChatTurn').updateMany(
      { alertStatus: { $in: ['retry', 'sending'] } },
      { $set: { alertStatus: 'failed' }, $unset: { nextAlertAt: 1 } }
    );
    controller.signal.throwIfAborted();
    fs.renameSync(file, dbPath);
    revoked = false;
  }
  void run().catch(() => { pairingError = !controller.signal.aborted; }).finally(() => {
    clearTimeout(timer);
    pairing = undefined;
    fs.rm(file, { force: true }, () => {});
    if (!revoked && !pairingError && !controller.signal.aborted) startListening();
  });
}

function cancelPairing() {
  if (pairing) {
    pairing.qr = null;
    pairing.controller.abort();
  }
}

async function logout(linkId) {
  const active = await client?.catch(() => null);
  if (!active || !linkId || active.linkId !== linkId || signingOut || pairing ||
      revoked || active.socket.getStatus() !== 'open') {
    throw Object.assign(new Error('Connection changed. Refresh WhatsApp status and try again.'), { status: 409 });
  }
  signingOut = true;
  try {
    await active.socket.logout();
    revoked = true;
    try { await active.socket.destroy(); } finally {
      active.auth.close();
      client = undefined;
      fs.rmSync(dbPath, { force: true });
    }
  } finally { signingOut = false; }
}

module.exports = { linkAccount, notifyOwner, sendViaSocket, readOwnerReply, startListening, status, startPairing, cancelPairing, logout };
