const mongoose = require('mongoose');
const { normalizeMobile, validEmail } = require('../../../../shared/leadContact.mjs');

const leadSchema = new mongoose.Schema({
  name: { type: String, maxlength: 80 },
  phone: { type: String, required: true, maxlength: 16, validate: value => normalizeMobile(value) === value },
  email: { type: String, required: true, maxlength: 254, validate: validEmail },
  city: { type: String, maxlength: 80 },
  location: new mongoose.Schema({
    lat: { type: Number, min: -90, max: 90, required: true },
    lng: { type: Number, min: -180, max: 180, required: true }
  }, { _id: false }),
  consentedAt: { type: Date, required: true }
}, { _id: false });

const schema = new mongoose.Schema({
  thread: { type: String, required: true },
  page: { type: String, enum: ['home', 'work', 'blog', 'contact'] },
  source: { type: String, enum: ['text', 'voice', 'suggestion', 'follow-up', 'team'] },
  mode: { type: String, enum: ['auto', 'ai', 'human'] },
  alertId: { type: String, index: true, sparse: true },
  alertKind: { type: String, enum: ['conversation', 'notice'] },
  alertKey: String,
  alertAttempts: Number,
  alertStatus: { type: String, enum: ['sending', 'retry', 'sent', 'failed'] },
  nextAlertAt: { type: Date, index: true, sparse: true },
  inboundId: { type: String, unique: true, sparse: true },
  teamChannel: { type: String, enum: ['admin', 'whatsapp'] },
  resumed: Boolean,
  lead: leadSchema,
  message: { type: String, required: true, maxlength: 4000 },
  reply: String
}, { timestamps: true, versionKey: false });

schema.index({ thread: 1, createdAt: -1, _id: -1 });
schema.index({ createdAt: -1, _id: -1 });
module.exports = mongoose.model('ChatTurn', schema);
