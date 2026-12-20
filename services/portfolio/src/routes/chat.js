const express = require('express');
const support = require('../support');
const presence = require('../presence');
const { rateLimit } = require('express-rate-limit');
const requireAdmin = require('../../../../server/src/middleware/adminAuth');
const { saveQuestion, listMessages } = require('../chatStorage');
const { initialAlert, deliver } = require('../alertDelivery');
const { generateReply } = require('../assistant');
const ChatTurn = require('../models/ChatTurn');
const parseLead = require('../chatLead');

const router = express.Router();
const chatLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: 'Please wait a few minutes before sending another message.' }
});

router.get('/session', support.history);
router.get('/events', support.listen);
router.post('/presence', rateLimit({
  windowMs: 60000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false
}), presence.update);
router.get('/inbox', requireAdmin, listMessages);
router.get('/inbox/presence', requireAdmin, presence.listen);
router.get('/inbox/events', requireAdmin, support.listenAdmin);
router.post('/inbox/reply', requireAdmin, support.adminReply);

router.post(['/', '/lead'], chatLimiter, async (req, res) => {
  const followUp = req.path.toLowerCase().startsWith('/lead');
  const { lead, error } = followUp ? parseLead(req.body) : {};
  if (error) return res.status(400).json({ success: false, error });
  let message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message && lead) message = 'Requested a follow-up';
  if (!message || message.length > 800) {
    return res.status(400).json({ success: false, error: 'Message is required and must be 800 characters or fewer.' });
  }

  if (!lead && req.body.action === 'resume') {
    return res.status(409).json({ success: false, error: 'Refresh the page to open team chat.' });
  }
  let turn;
  try {
    turn = await saveQuestion(req, res, message, lead, {
      ...initialAlert(!lead && req.body.action === 'human'),
      ...(!lead && { mode: 'human' })
    });
  } catch {
    return res.status(503).json({ success: false, saved: false, error: 'Could not save your message. Please try again.' });
  }

  let reply = null;
  if (!lead) {
    try {
      reply = await generateReply(message);
      if (reply) await ChatTurn.updateOne({ _id: turn._id }, { $set: { reply } });
    } catch {
      reply = null;
    }
  }

  void deliver(turn).catch(() => console.warn('[portfolio] Could not record WhatsApp status.'));
  if (!lead) support.changed(turn.thread);
  return res.status(201).json({ success: true, saved: true, mode: turn.mode, reply });
});

module.exports = router;
