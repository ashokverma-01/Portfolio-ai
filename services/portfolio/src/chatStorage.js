const { randomBytes, createHash } = require('node:crypto');
const ChatTurn = require('./models/ChatTurn');

function sessionId(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)portfolio_chat=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function threadFor(req) {
  const session = sessionId(req);
  return session && createHash('sha256').update(session).digest('hex');
}

async function saveQuestion(req, res, message, lead, state = {}) {
  const existing = sessionId(req);
  const session = existing || randomBytes(32).toString('hex');
  const thread = createHash('sha256').update(session).digest('hex');
  const page = ['home', 'work', 'blog', 'contact'].includes(req.body.page) ? req.body.page : undefined;
  const source = lead ? 'follow-up' : ['voice', 'suggestion'].includes(req.body.source) ? req.body.source : 'text';
  const turn = await ChatTurn.create({ thread, message, page, source, lead, ...state });
  if (!existing) {
    res.cookie('portfolio_chat', session, {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api/chat'
    });
  }
  return turn;
}

// Browser messages and WhatsApp upserts can receive ObjectIds from different
// processes in the same second. Break timestamp ties with the ID only.
function olderThan(cursor, key) {
  return { $or: [
    { createdAt: { $lt: cursor.createdAt } },
    { createdAt: cursor.createdAt, [key]: { $lt: cursor._id } }
  ] };
}

const visitorsPerPage = 5;

async function listThreads(cursor, leadsOnly, page) {
  // Page after grouping, otherwise busy conversations repeat on every page.
  const pipeline = [
    { $sort: { createdAt: -1, _id: -1 } },
    { $group: {
      _id: '$thread',
      latest: { $first: '$_id' },
      createdAt: { $first: '$createdAt' },
      startedAt: { $last: '$createdAt' },
      message: { $first: { $ifNull: ['$reply', '$message'] } },
      source: { $first: { $cond: ['$reply', 'assistant', '$source'] } },
      count: { $sum: { $cond: ['$reply', 2, 1] } },
      hasLead: { $max: { $ne: [{ $ifNull: ['$lead.consentedAt', null] }, null] } }
    } },
    ...(leadsOnly ? [{ $match: { hasLead: true } }] : []),
    ...(cursor ? [{ $match: olderThan(cursor, 'latest') }] : []),
    { $sort: { createdAt: -1, latest: -1 } }
  ];
  const rows = [
    ...(page ? [{ $skip: (page - 1) * visitorsPerPage }] : []),
    { $limit: page ? visitorsPerPage : 31 },
    { $project: {
      _id: '$latest', thread: '$_id', createdAt: 1, startedAt: 1, source: 1, count: 1,
      message: { $substrCP: ['$message', 0, 120] }
    } }
  ];
  if (!page) return ChatTurn.aggregate([...pipeline, ...rows]);
  const [result] = await ChatTurn.aggregate([
    ...pipeline, { $facet: { rows, totals: [{ $count: 'count' }] } }
  ]);
  return { rows: result.rows, total: result.totals[0]?.count ?? 0 };
}

async function listMessages(req, res, next) {
  const { before, thread, page } = req.query;
  const threadsView = req.query.view === 'threads' && thread === undefined;
  if (page !== undefined && (!threadsView || before !== undefined ||
    typeof page !== 'string' || !/^[1-9]\d{0,8}$/.test(page))) return res.sendStatus(400);
  const filter = {};
  if (req.query.leads === '1') filter['lead.consentedAt'] = { $exists: true };
  if (before !== undefined) {
    if (typeof before !== 'string' || !/^[a-f0-9]{24}$/.test(before)) return res.sendStatus(400);
  }
  if (thread !== undefined) {
    if (typeof thread !== 'string' || !/^[a-f0-9]{64}$/.test(thread)) return res.sendStatus(400);
    filter.thread = thread;
  }
  try {
    const cursor = before && await ChatTurn.findById(before).select('createdAt').lean();
    if (before && !cursor) return res.sendStatus(400);
    if (cursor) Object.assign(filter, olderThan(cursor, '_id'));
    const items = threadsView
      ? await listThreads(cursor, req.query.leads === '1', Number(page))
      : await ChatTurn.find(filter).sort({ createdAt: -1, _id: -1 }).limit(31)
        .select('thread message reply page source teamChannel lead createdAt mode alertStatus').lean();
    const messages = page ? items.rows : items.slice(0, 30);
    const pagination = page
      ? { page: Number(page), pageSize: visitorsPerPage, total: items.total, more: Number(page) * visitorsPerPage < items.total }
      : { more: items.length > 30 };
    const threads = [...new Set(messages.map(item => item.thread))];
    const contacts = threads.length ? await ChatTurn.aggregate([
      { $match: { thread: { $in: threads }, 'lead.consentedAt': { $exists: true } } },
      { $sort: { thread: 1, createdAt: -1, _id: -1 } },
      { $group: { _id: '$thread', lead: { $first: '$lead' } } }
    ]) : [];
    res.json({ success: true, messages, contacts: Object.fromEntries(contacts.map(row => [row._id, row.lead])), ...pagination });
  } catch (error) {
    next(error);
  }
}

module.exports = { saveQuestion, listMessages, threadFor };
