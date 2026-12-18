const express = require('express');
const { rateLimit } = require('express-rate-limit');
const requireAdmin = require('../../../../server/src/middleware/adminAuth');
const whatsapp = require('../whatsapp');

const router = express.Router();
router.use(requireAdmin);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

async function showStatus(req, res, next) {
  try { res.json(await whatsapp.status()); }
  catch (error) { next(error); }
}

router.get('/', showStatus);
router.post('/connect', rateLimit({
  windowMs: 60_000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Please wait a minute before requesting another code.' }
}), async (req, res, next) => {
  try { await whatsapp.startPairing(); next(); }
  catch (error) { next(error); }
}, showStatus);
router.post('/cancel', (_req, _res, next) => {
  whatsapp.cancelPairing();
  next();
}, showStatus);
router.post('/logout', async (req, res, next) => {
  if (req.body?.confirm !== true) return res.status(400).json({ error: 'Confirm WhatsApp logout first.' });
  try {
    await whatsapp.logout(req.body.linkId);
    if (req.body.changeNumber === true) await whatsapp.startPairing();
    next();
  } catch (error) { next(error); }
}, showStatus);

module.exports = router;
