const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const VisitorPhoto = require('../models/VisitorPhoto');
const getCloudinary = require('../../../../services/media/src/cloudinary');
const requireAdmin = require('../../../../server/src/middleware/adminAuth');

const router = express.Router();
const COOKIE_NAME = 'portfolio_visitor_id';
const supportedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => supportedTypes.has(file.mimetype)
    ? callback(null, true)
    : callback(Object.assign(new Error('Choose a JPG, PNG, WEBP, or GIF photo.'), { status: 415 }))
});
const visitorUploadLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: 'Upload limit reached. Please try again later.' }
});

function getVisitorId(req) {
  const pair = (req.headers.cookie || '').split(';').map((item) => item.trim()).find((item) => item.startsWith(`${COOKIE_NAME}=`));
  return pair ? decodeURIComponent(pair.slice(COOKIE_NAME.length + 1)) : '';
}

function setVisitorCookie(res, visitorId) {
  res.cookie(COOKIE_NAME, visitorId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 365 * 24 * 60 * 60 * 1000,
    path: '/'
  });
}

function uploadToCloudinary(cloudinary, buffer) {
  return new Promise((resolve, reject) => {
    cloudinary.uploader.upload_stream({
      folder: `${process.env.CLOUDINARY_FOLDER || 'studio_portfolio_uploads'}/visitor_photos`,
      resource_type: 'image'
    }, (error, result) => error ? reject(error) : resolve(result)).end(buffer);
  });
}

async function removeCloudinaryImage(cloudinary, publicId) {
  if (!publicId) return;
  try { await cloudinary.uploader.destroy(publicId, { resource_type: 'image' }); }
  catch { console.warn('[portfolio] Could not remove a replaced visitor photo from Cloudinary.'); }
}

router.get('/visitor/photo', async (req, res, next) => {
  try {
    const visitorId = getVisitorId(req);
    const photo = visitorId ? await VisitorPhoto.findOne({ visitorId }).select('imageUrl updatedAt').lean() : null;
    return res.json({ success: true, photo: photo ? { imageUrl: photo.imageUrl, updatedAt: photo.updatedAt } : null });
  } catch (error) { return next(error); }
});

router.post('/visitor/photo', visitorUploadLimit, upload.single('image'), async (req, res, next) => {
  let cloudinary;
  let uploaded;
  try {
    if (!req.file?.buffer?.length) return res.status(400).json({ success: false, error: 'Choose a photo to upload.' });
    cloudinary = getCloudinary();
    if (!cloudinary) return res.status(503).json({ success: false, error: 'Photo storage is not configured.' });

    const visitorId = getVisitorId(req) || crypto.randomUUID();
    const previous = await VisitorPhoto.findOne({ visitorId }).select('cloudinaryPublicId').lean();
    uploaded = await uploadToCloudinary(cloudinary, req.file.buffer);
    const saved = await VisitorPhoto.findOneAndUpdate({ visitorId }, {
      $set: { imageUrl: uploaded.secure_url, cloudinaryPublicId: uploaded.public_id }
    }, { upsert: true, returnDocument: 'after', runValidators: true });

    setVisitorCookie(res, visitorId);
    await removeCloudinaryImage(cloudinary, previous?.cloudinaryPublicId);
    return res.json({ success: true, photo: { imageUrl: saved.imageUrl, updatedAt: saved.updatedAt } });
  } catch (error) {
    if (uploaded?.public_id && cloudinary) await removeCloudinaryImage(cloudinary, uploaded.public_id);
    if ([401, 403].includes(Number(error.http_code || error.statusCode))) {
      return res.status(503).json({ success: false, error: 'Photo storage rejected its credentials. Please contact the site administrator.' });
    }
    return next(error);
  }
});

router.delete('/visitor/photo', async (req, res, next) => {
  try {
    const visitorId = getVisitorId(req);
    if (!visitorId) return res.json({ success: true });
    const photo = await VisitorPhoto.findOneAndDelete({ visitorId }).select('cloudinaryPublicId').lean();
    if (photo?.cloudinaryPublicId) await removeCloudinaryImage(getCloudinary(), photo.cloudinaryPublicId);
    res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' });
    return res.json({ success: true });
  } catch (error) { return next(error); }
});

router.get('/visitor-photos', requireAdmin, async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(48, Math.max(1, Number.parseInt(req.query.limit, 10) || 24));
    const [photos, total] = await Promise.all([
      VisitorPhoto.find().sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      VisitorPhoto.countDocuments()
    ]);
    return res.json({
      success: true,
      photos: photos.map((photo) => ({ id: photo._id, visitorRef: photo.visitorId.slice(-6).toUpperCase(), imageUrl: photo.imageUrl, updatedAt: photo.updatedAt })),
      total,
      page,
      pageCount: Math.max(1, Math.ceil(total / limit))
    });
  } catch (error) { return next(error); }
});

router.delete('/visitor-photos/:id', requireAdmin, async (req, res, next) => {
  try {
    const photo = await VisitorPhoto.findByIdAndDelete(req.params.id).select('cloudinaryPublicId').lean();
    if (!photo) return res.status(404).json({ success: false, error: 'Visitor photo was not found.' });
    await removeCloudinaryImage(getCloudinary(), photo.cloudinaryPublicId);
    return res.json({ success: true, message: 'Visitor photo removed.' });
  } catch (error) { return next(error); }
});

module.exports = router;
