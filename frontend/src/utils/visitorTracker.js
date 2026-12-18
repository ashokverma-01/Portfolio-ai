import React from 'react';

const VISITOR_KEY = 'av_visitor_id';
const SESSION_KEY = 'av_session_id';

function getId(storage, key) {
  try {
    let id = storage.getItem(key);
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      storage.setItem(key, id);
    }
    return id;
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function sendTrack(payload, useBeacon = false) {
  const body = JSON.stringify(payload);
  if (useBeacon && navigator.sendBeacon) {
    const blob = new Blob([body], { type: 'application/json' });
    navigator.sendBeacon('/api/analytics/track', blob);
    return;
  }
  fetch('/api/analytics/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true
  }).catch(() => {});
}

export function useVisitorTracker(page) {
  const lastTickRef = React.useRef(Date.now());

  React.useEffect(() => {
    const visitorId = getId(window.localStorage, VISITOR_KEY);
    const sessionId = getId(window.sessionStorage, SESSION_KEY);
    const path = window.location.pathname || `/${page}`;

    sendTrack({
      visitorId,
      sessionId,
      path,
      title: document.title,
      referrer: document.referrer || '',
      screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`
    });
    lastTickRef.current = Date.now();
  }, [page]);

  React.useEffect(() => {
    const visitorId = getId(window.localStorage, VISITOR_KEY);
    const sessionId = getId(window.sessionStorage, SESSION_KEY);

    const flushDuration = (useBeacon = false) => {
      if (document.visibilityState === 'hidden' && !useBeacon) return;
      const now = Date.now();
      const elapsedSec = Math.round((now - lastTickRef.current) / 1000);
      lastTickRef.current = now;
      if (elapsedSec > 0 && elapsedSec < 3600) {
        sendTrack({ visitorId, sessionId, durationSec: elapsedSec }, useBeacon);
      }
    };

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') flushDuration(false);
    }, 15000);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushDuration(true);
      else lastTickRef.current = Date.now();
    };

    const onPageHide = () => flushDuration(true);

    const onClick = (e) => {
      const target = e.target?.closest?.('a, button');
      if (!target) return;
      const card = target.closest('[data-project-name], .project-card, .work-card, article');
      const projectName = card?.getAttribute?.('data-project-name')
        || card?.querySelector?.('h2, h3, .project-title')?.textContent?.trim();
      const label = projectName
        ? `${projectName} (${target.textContent?.trim().slice(0, 40) || 'click'})`
        : target.getAttribute('aria-label') || target.textContent?.trim().slice(0, 60);
      if (!label) return;
      const isProject = Boolean(projectName) || /demo|github|live|case study|explore work/i.test(label);
      if (!isProject) return;
      sendTrack({
        visitorId,
        sessionId,
        event: { type: 'project_click', label, path: window.location.pathname }
      });
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('click', onClick, true);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('click', onClick, true);
    };
  }, []);
}
