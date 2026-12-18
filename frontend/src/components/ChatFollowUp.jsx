import React from 'react';
import { contactErrors } from '../../../shared/leadContact.mjs';

export default function ChatFollowUp({ page, onSaved }) {
  const [location, setLocation] = React.useState(null);
  const [locating, setLocating] = React.useState(false);
  const [locationError, setLocationError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const [contact, setContact] = React.useState({ phone: '', email: '' });
  const [touched, setTouched] = React.useState({});
  const errors = contactErrors(contact.phone, contact.email);

  function contactInput(name) {
    const showError = Boolean(errors[name] && (touched[name] || contact[name]));
    return {
      name,
      required: true,
      value: contact[name],
      'aria-invalid': showError,
      'aria-describedby': showError ? 'follow-up-' + name + '-error' : undefined,
      onChange: event => {
        setContact({ ...contact, [name]: event.target.value });
        setError('');
      },
      onBlur: () => setTouched(previous => ({ ...previous, [name]: true }))
    };
  }

  function locate() {
    const unavailable = () => {
      setLocating(false);
      setLocationError('Location unavailable. Type your city or skip this step.');
    };
    if (!navigator.geolocation) return unavailable();
    setLocationError('');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocation({ shared: true, lat: Number(coords.latitude.toFixed(2)), lng: Number(coords.longitude.toFixed(2)) });
      setLocating(false);
    }, unavailable, { enableHighAccuracy: false, timeout: 8000 });
  }

  async function submit(event) {
    event.preventDefault();
    if (saving || locating) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const invalid = contactErrors(data.phone, data.email);
    if (invalid.phone || invalid.email) {
      setTouched({ phone: true, email: true });
      event.currentTarget.elements.namedItem(invalid.phone ? 'phone' : 'email').focus();
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/chat/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, consent: data.consent === 'on', page, location })
      });
      const result = await response.json();
      if (response.ok && result.saved) return onSaved();
      setError(result.error || 'Could not save your request. Please retry.');
    } catch {
      setError('Could not confirm your request. Check your connection.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="chat-follow-up" onSubmit={submit}>
      <h3>Request a follow-up</h3>
      <p>Mobile and email are both required.</p>
      <div className="chat-lead-row">
        <label>Name (optional)<input name="name" maxLength={80} autoComplete="name" /></label>
        <label>City (optional)<input name="city" maxLength={80} autoComplete="address-level2" /></label>
      </div>
      <label>Mobile *
        <input {...contactInput('phone')} type="tel" inputMode="tel" maxLength={32} autoComplete="tel"
          placeholder="10 digits or +country code" />
        {errors.phone && (touched.phone || contact.phone) &&
          <span className="portfolio-chat-error" id="follow-up-phone-error">{errors.phone}</span>}
      </label>
      <label>Email *
        <input {...contactInput('email')} type="email" maxLength={254} autoComplete="email" autoCapitalize="none"
          spellCheck={false} placeholder="name@example.com" />
        {errors.email && (touched.email || contact.email) &&
          <span className="portfolio-chat-error" id="follow-up-email-error">{errors.email}</span>}
      </label>
      {location ? (
        <p>Approx. {location.lat}, {location.lng} · <button className="chat-link" type="button"
          disabled={saving} onClick={() => setLocation(null)}>Remove location</button></p>
      ) : (
        <button className="chat-link" type="button" onClick={locate} disabled={locating || saving}>
          {locating ? 'Finding location…' : '+ Add approximate location'}
        </button>
      )}
      {locationError && <p role="status">{locationError}</p>}
      <label>Project note (optional)<input name="message" maxLength={500} /></label>
      <label className="chat-consent">
        <input type="checkbox" name="consent" required />
        <span>Save these details with my chat and contact me about this enquiry by call, WhatsApp or email.</span>
      </label>
      {error && <p className="portfolio-chat-error" role="alert">{error}</p>}
      <button className="chat-request-submit" type="submit" disabled={saving || locating || !!errors.phone || !!errors.email}>
        {saving ? 'Saving…' : 'Send request'}
      </button>
    </form>
  );
}
