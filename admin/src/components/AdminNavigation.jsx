import React from 'react';
import { Icon } from './AdminUI.jsx';
import { navItems } from '../config/adminContent.js';

const icons = {
  overview: 'grid', projects: 'layers', articles: 'journal', inquiries: 'inbox',
  stats: 'sliders', chats: 'chat', whatsapp: 'phone', visitors: 'inbox'
};

export default function AdminNavigation({ activeSection, activeLabel, unreadCount, onSelect }) {
  const [open, setOpen] = React.useState(false);
  const container = React.useRef(null);
  const trigger = React.useRef(null);

  React.useEffect(() => {
    if (!open) return;
    const mobile = window.matchMedia('(max-width: 720px)');
    const close = () => setOpen(false);
    const closeOutside = event => {
      if (!container.current?.contains(event.target)) close();
    };
    const escape = event => {
      if (event.key === 'Escape') {
        close();
        trigger.current?.focus({ preventScroll: true });
      }
    };
    mobile.addEventListener('change', close);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', escape);
    return () => {
      mobile.removeEventListener('change', close);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function selectSection(id) {
    onSelect(id);
    if (open) {
      setOpen(false);
      trigger.current.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  return <div className="admin-navigation" ref={container}>
    <button type="button" ref={trigger} className="admin-mobile-nav"
      aria-label={'Admin section, ' + activeLabel} aria-expanded={open}
      aria-controls="admin-sections" onClick={() => setOpen(value => !value)}>
      {activeLabel}<Icon name="chevron" />
    </button>
    {open && <div className="admin-nav-shade" aria-hidden="true" onClick={() => setOpen(false)} />}
    <nav id="admin-sections" className={'admin-nav' + (open ? ' is-open' : '')} aria-label="Admin sections">
      {navItems.map(item => {
        const active = activeSection === item.id;
        return <button key={item.id} type="button" className={active ? 'is-active' : ''}
          aria-current={active ? 'page' : undefined} onClick={() => selectSection(item.id)}>
          <span className="admin-nav-mark" aria-hidden="true">{item.mark}</span>
          <Icon name={icons[item.id]} />
          <span>{item.label}</span>
          {item.id === 'inquiries' && unreadCount > 0 && <b>{unreadCount}</b>}
        </button>;
      })}
    </nav>
  </div>;
}
