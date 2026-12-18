const mongoose = require('mongoose');

module.exports = mongoose.model('VisitorPhoto', new mongoose.Schema({
  visitorId: { type: String, required: true, unique: true, index: true },
  imageUrl: { type: String, required: true },
  cloudinaryPublicId: { type: String, required: true }
}, { timestamps: true, versionKey: false }));
