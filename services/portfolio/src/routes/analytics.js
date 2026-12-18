const express = require('express');
const VisitorSession = require('../models/VisitorSession');
const requireAdmin = require('../../../../server/src/middleware/adminAuth');

const router = express.Router();

function parseUserAgent(ua = '') {
  const s = String(ua);
  const type = /ipad|tablet/i.test(s) ? 'Tablet' : /mobi|android|iphone|ipod/i.test(s) ? 'Mobile' : 'Desktop';

  let os = 'Unknown';
  if (/windows nt/i.test(s)) os = 'Windows';
  else if (/mac os x|macintosh/i.test(s)) os = /iphone|ipad|ipod/i.test(s) ? 'iOS' : 'macOS';
  else if (/android/i.test(s)) os = 'Android';
  else if (/linux/i.test(s)) os = 'Linux';

  let browser = 'Unknown';
  if (/edg\//i.test(s)) browser = 'Edge';
  else if (/opr\//i.test(s) || /opera/i.test(s)) browser = 'Opera';
  else if (/chrome|crios/i.test(s)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(s)) browser = 'Firefox';
  else if (/safari/i.test(s)) browser = 'Safari';

  return { type, os, browser };
}

function parseSource(referrer = '') {
  if (!referrer) return 'Direct';
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, '').toLowerCase();
    if (host.includes('linkedin.')) return 'LinkedIn';
    if (host.includes('instagram.')) return 'Instagram';
    if (host.includes('google.')) return 'Google';
    if (host.includes('github.')) return 'GitHub';
    if (host.includes('twitter.') || host.includes('x.com') || host === 't.co') return 'X / Twitter';
    if (host.includes('facebook.') || host.includes('fb.')) return 'Facebook';
    if (host.includes('youtube.')) return 'YouTube';
    return host || 'Direct';
  } catch {
    return 'Direct';
  }
}

function isPrivateIp(ip = '') {
  return !ip || ip === '::1' || ip === '127.0.0.1' || ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('::ffff:127.') || ip.startsWith('::ffff:192.168.') || ip.startsWith('::ffff:10.');
}

async function lookupGeo(sessionId, rawIp) {
  const ip = String(rawIp || '').replace(/^::ffff:/, '').trim();
  if (isPrivateIp(ip)) {
    await VisitorSession.updateOne(
      { sessionId },
      { $set: { location: { city: 'Local Network', region: '', country: 'LAN', isp: 'Local' } } }
    ).catch(() => {});
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,isp`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return;
    const data = await res.json();
    if (data?.status !== 'success') return;
    await VisitorSession.updateOne(
      { sessionId },
      {
        $set: {
          location: {
            city: data.city || 'Unknown',
            region: data.regionName || '',
            country: data.country || 'Unknown',
            isp: data.isp || ''
          }
        }
      }
    ).catch(() => {});
  } catch {
    // Geo lookup is best-effort and must never fail tracking.
  }
}

router.post('/track', async (req, res, next) => {
  try {
    const { visitorId, sessionId, path, title, referrer, screen, event, durationSec } = req.body || {};
    if (!visitorId || !sessionId || typeof visitorId !== 'string' || typeof sessionId !== 'string') {
      return res.status(400).json({ success: false, error: 'visitorId and sessionId are required.' });
    }

    const now = new Date();
    const existing = await VisitorSession.findOne({ sessionId });

    if (!existing) {
      const priorCount = await VisitorSession.countDocuments({ visitorId });
      const ua = parseUserAgent(req.headers['user-agent']);
      const clientIp = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
      const cleanPath = typeof path === 'string' && path.trim() ? path.trim().slice(0, 300) : '/';

      await VisitorSession.create({
        visitorId: visitorId.slice(0, 80),
        sessionId: sessionId.slice(0, 80),
        isReturning: priorCount > 0,
        visitCount: priorCount + 1,
        ip: clientIp.slice(0, 80),
        referrer: typeof referrer === 'string' ? referrer.slice(0, 500) : '',
        source: parseSource(referrer),
        device: { ...ua, screen: typeof screen === 'string' ? screen.slice(0, 40) : '' },
        pages: [{ path: cleanPath, title: typeof title === 'string' ? title.slice(0, 200) : '', enteredAt: now, durationSec: 0 }],
        startedAt: now,
        lastSeenAt: now
      });

      void lookupGeo(sessionId, clientIp);
      return res.json({ success: true });
    }

    const update = { $set: { lastSeenAt: now } };
    const inc = {};

    if (typeof durationSec === 'number' && durationSec > 0 && durationSec < 3600) {
      const delta = Math.round(durationSec);
      inc.totalDurationSec = delta;
      if (existing.pages.length > 0) {
        const lastIdx = existing.pages.length - 1;
        inc[`pages.${lastIdx}.durationSec`] = delta;
      }
    }

    if (typeof path === 'string' && path.trim()) {
      const cleanPath = path.trim().slice(0, 300);
      const lastPage = existing.pages[existing.pages.length - 1];
      if (!lastPage || lastPage.path !== cleanPath) {
        update.$push = update.$push || {};
        update.$push.pages = { path: cleanPath, title: typeof title === 'string' ? title.slice(0, 200) : '', enteredAt: now, durationSec: 0 };
      }
    }

    if (event && typeof event.type === 'string' && typeof event.label === 'string') {
      update.$push = update.$push || {};
      update.$push.events = {
        type: event.type.slice(0, 60),
        label: event.label.slice(0, 200),
        path: typeof event.path === 'string' ? event.path.slice(0, 300) : '',
        at: now
      };
    }

    if (Object.keys(inc).length) update.$inc = inc;
    await VisitorSession.updateOne({ sessionId }, update);
    return res.json({ success: true });
  } catch (e) {
    next(e);
  }
});

router.get('/visitors', requireAdmin, async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const filter = {};
    if (req.query.returning === 'true') filter.isReturning = true;
    if (req.query.source) filter.source = String(req.query.source);

    const [sessions, totalSessions, uniqueVisitors, returningVisitors, topSources, topPages, topEvents] = await Promise.all([
      VisitorSession.find(filter).sort({ lastSeenAt: -1 }).limit(limit).lean(),
      VisitorSession.countDocuments(),
      VisitorSession.distinct('visitorId').then((ids) => ids.length),
      VisitorSession.countDocuments({ isReturning: true }),
      VisitorSession.aggregate([
        { $group: { _id: '$source', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 6 }
      ]),
      VisitorSession.aggregate([
        { $unwind: '$pages' },
        { $group: { _id: '$pages.path', views: { $sum: 1 }, avgDuration: { $avg: '$pages.durationSec' } } },
        { $sort: { views: -1 } },
        { $limit: 8 }
      ]),
      VisitorSession.aggregate([
        { $unwind: '$events' },
        { $group: { _id: '$events.label', count: { $sum: 1 }, type: { $first: '$events.type' } } },
        { $sort: { count: -1 } },
        { $limit: 8 }
      ])
    ]);

    res.json({
      success: true,
      summary: { totalSessions, uniqueVisitors, returningVisitors, topSources, topPages, topEvents },
      sessions
    });
  } catch (e) {
    next(e);
  }
});

router.delete('/visitors', requireAdmin, async (req, res, next) => {
  try {
    await VisitorSession.deleteMany({});
    res.json({ success: true, message: 'Visitor logs cleared.' });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
