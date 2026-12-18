import React from 'react';
import { heartbeatMs, typingIdleMs, typingRenewMs } from '../../../shared/chatPresence.mjs';

// Each document has its own ID. The server identifies the visitor via the
// HttpOnly chat cookie, including when several tabs share that cookie.
export default function useChatPresence(page, composing) {
  const presence = React.useRef(null);
  const currentPage = React.useRef(page);
  React.useEffect(() => {
    const tab = Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('');
    let sequence = 0;
    let tracked = true;
    let closed = false;
    let focused = document.hasFocus();
    let typing = false;
    let lastTyping = 0;
    let stopTimer;
    let lastSignal = '';

    function clearTyping() {
      clearTimeout(stopTimer);
      typing = false;
    }
    function report(force = false) {
      const state = closed ? 'closed' : document.hidden || !focused ? 'away' : 'online';
      if (state !== 'online' || !navigator.onLine) clearTyping();
      if (!tracked || !navigator.onLine) return;
      const page = currentPage.current;
      const signal = state + page + typing;
      if (!force && lastSignal === signal) return;
      lastSignal = signal;
      const id = ++sequence;
      const body = JSON.stringify({ tab, sequence: id, state, page, typing });
      // A mobile browser may suspend JS immediately after visibilitychange.
      if (state !== 'online' && navigator.sendBeacon?.('/api/chat/presence',
        new Blob([body], { type: 'application/json' }))) return;
      fetch('/api/chat/presence', {
        method: 'POST', keepalive: state !== 'online',
        headers: { 'Content-Type': 'application/json' },
        body
      }).then(response => {
        if (id === sequence && response.status === 204) tracked = false;
        if (id === sequence && !response.ok) lastSignal = '';
      }).catch(() => { if (id === sequence) lastSignal = ''; });
    }

    function setTyping(active) {
      clearTimeout(stopTimer);
      if (active && !document.hidden) focused = true;
      const renew = active && (!typing || Date.now() - lastTyping >= typingRenewMs);
      if (renew) lastTyping = Date.now();
      typing = active;
      report(renew);
      if (typing) stopTimer = setTimeout(() => setTyping(false), typingIdleMs);
    }
    function resume() {
      closed = false;
      tracked = true;
      report(true);
    }
    function leave() {
      closed = true;
      report();
    }
    function offline() {
      clearTyping();
      lastSignal = '';
    }
    function visibility() {
      if (document.hidden) blur();
      else focus();
    }
    function blur() {
      focused = false;
      report();
    }
    function focus() {
      focused = true;
      if (!tracked) resume(); // A chat may have started in another tab.
      else report();
    }
    function restore() {
      focused = !document.hidden && (document.hasFocus() || navigator.maxTouchPoints > 0);
      resume();
    }
    presence.current = { report, setTyping, resume };
    report();
    const timer = setInterval(() => {
      if (closed || document.hidden || !focused) return;
      if (typing && Date.now() - lastTyping >= typingIdleMs + typingRenewMs) clearTyping();
      report(true);
    }, heartbeatMs);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', focus);
    window.addEventListener('blur', blur);
    window.addEventListener('offline', offline);
    window.addEventListener('online', resume);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', restore);
    return () => {
      clearInterval(timer);
      clearTimeout(stopTimer);
      leave();
      presence.current = null;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', blur);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', resume);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', restore);
    };
  }, []);

  React.useEffect(() => {
    currentPage.current = page;
    if (!composing) presence.current?.setTyping(false);
    else presence.current?.report();
  }, [page, composing]);

  return presence;
}
