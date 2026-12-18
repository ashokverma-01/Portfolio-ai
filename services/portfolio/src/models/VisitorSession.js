const mongoose = require('mongoose');

const pageViewSchema = new mongoose.Schema({
  path: { type: String, required: true, trim: true, maxlength: 300 },
  title: { type: String, trim: true, maxlength: 200 },
  enteredAt: { type: Date, default: Date.now },
  durationSec: { type: Number, default: 0, min: 0 }
}, { _id: false });

const eventSchema = new mongoose.Schema({
  type: { type: String, required: true, trim: true, maxlength: 60 },
  label: { type: String, required: true, trim: true, maxlength: 200 },
  path: { type: String, trim: true, maxlength: 300 },
  at: { type: Date, default: Date.now }
}, { _id: false });

const visitorSessionSchema = new mongoose.Schema({
  visitorId: { type: String, required: true, index: true, trim: true, maxlength: 80 },
  sessionId: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
  isReturning: { type: Boolean, default: false },
  visitCount: { type: Number, default: 1, min: 1 },
  ip: { type: String, trim: true, maxlength: 80 },
  location: {
    city: { type: String, default: 'Unknown' },
    region: { type: String, default: '' },
    country: { type: String, default: 'Unknown' },
    isp: { type: String, default: '' }
  },
  referrer: { type: String, default: '', maxlength: 500 },
  source: { type: String, default: 'Direct', index: true },
  device: {
    type: { type: String, default: 'Desktop' },
    os: { type: String, default: 'Unknown' },
    browser: { type: String, default: 'Unknown' },
    screen: { type: String, default: '' }
  },
  pages: { type: [pageViewSchema], default: [] },
  events: { type: [eventSchema], default: [] },
  totalDurationSec: { type: Number, default: 0, min: 0 },
  startedAt: { type: Date, default: Date.now, index: true },
  lastSeenAt: { type: Date, default: Date.now, index: true }
});

module.exports = mongoose.model('VisitorSession', visitorSessionSchema);
