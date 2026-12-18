const { contactErrors, normalizeMobile } = require('../../../shared/leadContact.mjs');

function parseLead(body) {
  if (body?.consent !== true) return { error: 'Please allow the studio to contact you.' };
  const lead = { consentedAt: new Date() };
  for (const field of ['name', 'city', 'phone', 'email']) {
    const value = body[field] ?? '';
    const max = field === 'email' ? 254 : field === 'phone' ? 32 : 80;
    if (typeof value !== 'string' || value.length > max || /[\x00-\x1f\x7f]/.test(value)) {
      return { error: 'Check your ' + field + ' and try again.' };
    }
    if (value.trim()) lead[field] = value.trim();
  }
  const errors = contactErrors(lead.phone, lead.email);
  if (errors.phone || errors.email) return { error: errors.phone || errors.email };
  lead.phone = normalizeMobile(lead.phone);
  if (body.location != null) {
    const { shared, lat, lng } = body.location;
    if (shared !== true || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return { error: 'Remove the location or share it again.' };
    }
    lead.location = { lat: Number(lat.toFixed(2)), lng: Number(lng.toFixed(2)) };
  }
  return { lead };
}

module.exports = parseLead;
