import React from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './AdminUI.jsx';
import { formatDate } from '../config/adminContent.js';

const PAGE_SIZE = 24;

export default function VisitorPhotoGallery({ apiRequest }) {
  const [photos, setPhotos] = React.useState([]);
  const [page, setPage] = React.useState(1);
  const [pageCount, setPageCount] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [deleting, setDeleting] = React.useState('');
  const [error, setError] = React.useState('');
  const [selectedPhoto, setSelectedPhoto] = React.useState(null);

  const loadPhotos = React.useCallback(async (targetPage = 1) => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest(`/api/visitor-photos?page=${targetPage}&limit=${PAGE_SIZE}`);
      setPhotos(result.photos || []);
      setTotal(result.total || 0);
      setPageCount(result.pageCount || 1);
      setPage(result.page || targetPage);
    } catch (loadError) {
      setError(loadError.message || 'Visitor photos could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

  React.useEffect(() => { loadPhotos(1); }, [loadPhotos]);

  React.useEffect(() => {
    if (!selectedPhoto) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setSelectedPhoto(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedPhoto]);

  const removePhoto = async (photo) => {
    if (!window.confirm('Remove this visitor photo from the gallery and photo storage?')) return;
    setDeleting(photo.id);
    setError('');
    try {
      await apiRequest(`/api/visitor-photos/${photo.id}`, { method: 'DELETE' });
      setSelectedPhoto(null);
      const nextPage = photos.length === 1 && page > 1 ? page - 1 : page;
      await loadPhotos(nextPage);
    } catch (deleteError) {
      setError(deleteError.message || 'Visitor photo could not be removed.');
    } finally {
      setDeleting('');
    }
  };

  return <>
    <section className="admin-panel admin-visitor-gallery">
    <div className="admin-panel-heading">
      <div><span className="admin-eyebrow">ANONYMOUS VISITOR UPLOADS</span><h2>Visitor photos <small>{total} SAVED</small></h2></div>
      <button className="admin-button" type="button" onClick={() => loadPhotos(page)} disabled={loading}><Icon name="refresh" /> REFRESH</button>
    </div>
    <p className="admin-panel-intro">Each visitor sees only their own photo. These uploads are visible here and remain saved until replaced or removed.</p>
    {error && <p className="admin-visitor-gallery-error" role="alert">{error}</p>}
    {loading ? <div className="admin-visitor-gallery-empty">LOADING VISITOR PHOTOS…</div> : photos.length === 0 ? <div className="admin-visitor-gallery-empty">NO VISITOR PHOTOS YET</div> : <div className="admin-visitor-photo-grid">
      {photos.map((photo) => <article className="admin-visitor-photo-card" key={photo.id}>
        <button className="admin-visitor-photo-open" type="button" onClick={() => setSelectedPhoto(photo)} aria-label={`View full-size photo from visitor ${photo.visitorRef}`}><img src={photo.imageUrl} alt="Anonymous visitor portrait" loading="lazy" /><span>VIEW FULL SIZE</span></button>
        <div className="admin-visitor-photo-meta"><div><strong>VISITOR {photo.visitorRef}</strong><time>{formatDate(photo.updatedAt)}</time></div><button type="button" className="admin-visitor-photo-delete" onClick={() => removePhoto(photo)} disabled={deleting === photo.id} aria-label="Delete visitor photo" title="Delete photo">{deleting === photo.id ? 'DELETING…' : <><Icon name="trash" /><span>DELETE PHOTO</span></>}</button></div>
      </article>)}
    </div>}
    {pageCount > 1 && <div className="admin-visitor-gallery-pagination"><button className="admin-button" type="button" disabled={page <= 1 || loading} onClick={() => loadPhotos(page - 1)}>← PREVIOUS</button><span>PAGE {page} / {pageCount}</span><button className="admin-button" type="button" disabled={page >= pageCount || loading} onClick={() => loadPhotos(page + 1)}>NEXT →</button></div>}
    </section>
    {selectedPhoto && createPortal(<div className="admin-visitor-photo-lightbox" role="presentation" onClick={() => setSelectedPhoto(null)}>
      <section className="admin-visitor-photo-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-visitor-photo-dialog-title" onClick={(event) => event.stopPropagation()}>
        <header className="admin-visitor-photo-dialog-header">
          <div><span className="admin-eyebrow">ANONYMOUS UPLOAD / VISITOR {selectedPhoto.visitorRef}</span><h2 id="admin-visitor-photo-dialog-title">Full-size photo</h2><time>{formatDate(selectedPhoto.updatedAt)}</time></div>
          <button className="admin-visitor-photo-close" type="button" onClick={() => setSelectedPhoto(null)} aria-label="Close photo preview"><Icon name="close" /></button>
        </header>
        <div className="admin-visitor-photo-dialog-image"><img src={selectedPhoto.imageUrl} alt={`Full-size portrait from visitor ${selectedPhoto.visitorRef}`} /></div>
        <footer className="admin-visitor-photo-dialog-footer"><span>Stored until replaced or removed by admin</span><button className="admin-visitor-photo-delete" type="button" onClick={() => removePhoto(selectedPhoto)} disabled={deleting === selectedPhoto.id}>{deleting === selectedPhoto.id ? 'DELETING…' : <><Icon name="trash" /><span>DELETE PHOTO</span></>}</button></footer>
      </section>
    </div>, document.body)}
  </>;
}
