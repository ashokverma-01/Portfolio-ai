import React from 'react';

export function Icon({ name }) {
  const paths = {
    send: <path d="M21 3 9.5 14.5M21 3l-7 18-4.5-6.5L3 10Z" />,
    chevron: <path d="m6 9 6 6 6-6" />,
    visitor: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-1a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v1" /></>,
    chat: <path d="M21 15a3 3 0 0 1-3 3H9l-6 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3ZM8 9h8M8 13h5" />,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    phone: <><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M11 18h2" /></>,
    layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>,
    journal: <><path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v18H7.5A2.5 2.5 0 0 0 5 22V4.5Z" /><path d="M5 5h12M5 9h11M5 13h8" /></>,
    inbox: <><path d="M4 4h16l2 10v6H2v-6L4 4Z" /><path d="M2 14h5l2 3h6l2-3h5" /></>,
    sliders: <><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="9" cy="6" r="2" /><circle cx="15" cy="12" r="2" /><circle cx="8" cy="18" r="2" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    edit: <><path d="m4 16-.8 4.8L8 20l11.8-11.8a2.8 2.8 0 0 0-4-4L4 16Z" /><path d="m14.5 5.5 4 4" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3" /></>
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name] || paths.grid}</svg>;
}

export function Field({ label, value, onChange, multiline = false, ...props }) {
  const Control = multiline ? 'textarea' : 'input';
  return <label className="admin-field"><span>{label}</span><Control value={value ?? ''} onChange={onChange} {...props} /></label>;
}

export function StatCard({ label, value, meta, accent }) {
  return <article className={`admin-stat-card${accent ? ' is-accent' : ''}`}>
    <div className="admin-stat-top"><span>{label}</span><i /></div>
    <strong>{value}</strong>
    <small>{meta}</small>
  </article>;
}

export function Modal({ title, subtitle, onClose, children, onSubmit, submitLabel, busy }) {
  return <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="admin-modal" role="dialog" aria-modal="true" aria-label={title}>
      <header className="admin-modal-header"><div><span className="admin-eyebrow">CONTENT EDITOR / STUDIO</span><h2>{title}</h2><p>{subtitle}</p></div><button className="admin-icon-button" type="button" onClick={onClose} aria-label="Close editor"><Icon name="close" /></button></header>
      <form className="admin-modal-form" onSubmit={onSubmit}>{children}<footer><button className="admin-button" type="button" onClick={onClose}>CANCEL</button><button className="admin-button is-primary" type="submit" disabled={busy}>{busy ? 'SAVING…' : submitLabel}</button></footer></form>
    </section>
  </div>;
}
