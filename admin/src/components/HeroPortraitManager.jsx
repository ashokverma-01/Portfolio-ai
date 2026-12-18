import React from 'react';
import { Icon } from './AdminUI.jsx';

export default function HeroPortraitManager({ imageUrl, apiRequest, onSaved }) {
  const inputRef = React.useRef(null);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [error, setError] = React.useState('');

  const uploadPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setError('Choose a JPG, PNG, WEBP, or GIF image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Photo must be 5 MB or smaller.');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('Uploading photo and saving homepage image…');
    try {
      const formData = new FormData();
      formData.append('image', file, file.name);
      const uploaded = await apiRequest('/api/upload', { method: 'POST', body: formData });
      await apiRequest('/api/stats', {
        method: 'PUT',
        body: JSON.stringify({ hero_image_url: uploaded.url })
      });
      onSaved(uploaded.url);
      setMessage('Homepage portrait saved.');
    } catch (uploadError) {
      setMessage('');
      setError(uploadError.message || 'Photo could not be uploaded.');
    } finally {
      setBusy(false);
    }
  };

  const restoreDefault = async () => {
    setBusy(true);
    setError('');
    setMessage('Restoring the default portrait…');
    try {
      await apiRequest('/api/stats', {
        method: 'PUT',
        body: JSON.stringify({ hero_image_url: '' })
      });
      onSaved('');
      setMessage('Default portrait restored.');
    } catch (restoreError) {
      setMessage('');
      setError(restoreError.message || 'Could not restore the default portrait.');
    } finally {
      setBusy(false);
    }
  };

  return <section className="admin-hero-image-manager" aria-labelledby="admin-hero-image-title">
    <div className="admin-hero-image-preview">
      {imageUrl ? <img src={imageUrl} alt="Current homepage portrait" /> : <div className="admin-hero-image-empty"><span>AV</span><small>DEFAULT PORTRAIT</small></div>}
      <span className={`admin-hero-image-state${imageUrl ? ' is-saved' : ''}`}><i /> {imageUrl ? 'CUSTOM IMAGE LIVE' : 'DEFAULT IMAGE LIVE'}</span>
    </div>
    <div className="admin-hero-image-copy">
      <span className="admin-eyebrow">HOME / HERO IMAGE</span>
      <h3 id="admin-hero-image-title">Homepage portrait</h3>
      <p>Upload from here or the website header. The photo is stored in Cloudinary and its URL is saved in MongoDB for the homepage.</p>
      <div className="admin-hero-image-actions">
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={uploadPhoto} hidden />
        <button className="admin-button is-primary" type="button" onClick={() => inputRef.current?.click()} disabled={busy}><Icon name="plus" /> {busy ? 'SAVING…' : 'UPLOAD PHOTO'}</button>
        {imageUrl && <button className="admin-button" type="button" onClick={restoreDefault} disabled={busy}>RESTORE DEFAULT</button>}
      </div>
      <small className={error ? 'admin-hero-image-feedback is-error' : 'admin-hero-image-feedback'} role={error ? 'alert' : 'status'}>{error || message || 'JPG, PNG, WEBP, or GIF · up to 5 MB'}</small>
    </div>
  </section>;
}
