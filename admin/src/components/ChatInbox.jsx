import React from 'react';
import { typingLeaseMs } from '../../../shared/chatPresence.mjs';
import { Icon } from './AdminUI.jsx';
import './ChatInbox.css';

function ContactCard({ lead }) {
  const { name, city, email, phone, location, consentedAt } = lead;
  const coords = location && location.lat + ',' + location.lng;
  return (
    <aside className="inbox-contact">
      <strong>{name || 'Follow-up requested'}{city && ' · ' + city}</strong>
      <span>{[phone, email].filter(Boolean).join(' · ')}</span>
      <small>Contact permission given {new Date(consentedAt).toLocaleString('en-IN')}</small>
      <section aria-label="Follow-up actions">
        {phone && <>
          <a href={'https://wa.me/' + phone.slice(1)} target="_blank" rel="noreferrer">WhatsApp ↗</a>
          <a href={'tel:' + phone}>Call</a>
        </>}
        {email && <a href={'mailto:' + email}>Email</a>}
        {coords && <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(coords)}
          target="_blank" rel="noreferrer">Approx. location ↗</a>}
      </section>
    </aside>
  );
}

const date = value => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const time = value => new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const guest = thread => 'Guest ' + thread.slice(0, 8);

function mergeTurns(current, incoming) {
  const unique = new Map([...current, ...incoming].map(turn => [turn._id, turn]));
  return [...unique.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b._id.localeCompare(a._id));
}

// Use authenticated fetch so the admin key never appears in the event URL.
async function watchInbox(apiRequest, path, signal, onData, onActivity) {
  const response = await apiRequest('/api/chat/inbox/' + path, {
    signal, headers: { Accept: 'text/event-stream' }
  });
  if (!response.headers.get('content-type')?.startsWith('text/event-stream')) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (!signal.aborted) {
    const { done, value } = await reader.read();
    if (done || signal.aborted) return;
    onActivity?.();
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop();
    for (const frame of frames) {
      if (frame.startsWith('data: ')) onData(frame.slice(6));
    }
  }
}

function usePresence(apiRequest, threads) {
  const [statuses, setStatuses] = React.useState({});
  const ids = threads.slice().sort().join(',');
  React.useEffect(() => {
    if (!ids) return;
    let connection;
    let retry;
    let watchdog;
    const typingTimers = new Map();
    function disconnect() {
      connection?.abort();
      connection = null;
      clearTimeout(retry);
      clearTimeout(watchdog);
      typingTimers.forEach(timer => clearTimeout(timer));
      typingTimers.clear();
    }
    function update(data) {
      const status = JSON.parse(data);
      const id = status.thread;
      clearTimeout(typingTimers.get(id));
      if (status.typing) {
        // Stop displaying an old typing event if the mobile stream stalls.
        typingTimers.set(id, setTimeout(() => {
          setStatuses(previous => previous[id] === status
            ? { ...previous, [id]: { ...status, typing: false } } : previous);
        }, typingLeaseMs));
      }
      setStatuses(previous => ({ ...previous, [id]: status }));
    }
    async function connect() {
      disconnect();
      setStatuses({});
      if (!navigator.onLine || document.hidden) return;
      const controller = new AbortController();
      connection = controller;
      const armWatchdog = () => {
        clearTimeout(watchdog);
        // The server sends a keepalive every 8s, including on quiet chats.
        watchdog = setTimeout(connect, 18000);
      };
      armWatchdog();
      let delay = 2000;
      try {
        await watchInbox(apiRequest, 'presence?threads=' + ids, controller.signal, update, armWatchdog);
      } catch (err) {
        delay = Math.max(delay, (err.retryAfter || 0) * 1000);
      }
      if (!controller.signal.aborted) {
        disconnect();
        setStatuses({});
        retry = setTimeout(connect, delay);
      }
    }
    function restore(event) {
      if (event.persisted) connect();
    }
    connect();
    window.addEventListener('online', connect);
    window.addEventListener('offline', connect);
    window.addEventListener('pageshow', restore);
    document.addEventListener('visibilitychange', connect);
    return () => {
      disconnect();
      window.removeEventListener('online', connect);
      window.removeEventListener('offline', connect);
      window.removeEventListener('pageshow', restore);
      document.removeEventListener('visibilitychange', connect);
    };
  }, [apiRequest, ids]);
  return statuses;
}

function Presence({ status }) {
  const [now, setNow] = React.useState(Date.now);
  const seen = status?.lastSeen;
  React.useEffect(() => {
    if (!seen) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [seen]);
  if (!status) return <span className="inbox-presence">{navigator.onLine ? 'Connecting…' : 'You’re offline'}</span>;
  const minutes = Math.floor(Math.max(0, now - seen) / 60000);
  const relative = minutes < 1 ? 'just now' : minutes < 60 ? minutes + ' min ago'
    : minutes < 1440 ? Math.floor(minutes / 60) + ' hr ago' : date(seen);
  const page = { home: 'Home', work: 'Work', blog: 'Blog', contact: 'Contact' }[status.page];
  const label = status.state === 'online' ? (status.typing ? 'Typing…' : 'Online') + ' · ' + page
    : status.state === 'away' ? 'Away' + (seen && minutes >= 1 ? ' · ' + relative : '')
    : seen ? 'Last seen ' + relative : 'Offline';
  return <span className={'inbox-presence is-' + status.state}
    title={seen ? 'Last seen ' + date(seen) + ' · ' + time(seen) : label}>{label}</span>;
}

function useInbox(apiRequest, query, paused) {
  const [result, setResult] = React.useState(null);
  const [before, setBefore] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [retry, setRetry] = React.useState(0);
  const history = query.startsWith('thread=');

  React.useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    let timer;
    let reconnectTimer;
    let running = false;
    let failures = 0;
    let retryAt = 0;
    let older = Boolean(before);
    let pending = false;

    async function load() {
      if (running) { pending = true; return; }
      running = true;
      clearTimeout(timer);
      const params = new URLSearchParams(query);
      const append = older;
      if (append) params.set('before', before);
      let delay = 10000;
      try {
        const data = await apiRequest('/api/chat/inbox?' + params, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!Array.isArray(data.messages) || !data.contacts) throw new Error('Invalid inbox response');
        setResult(previous => {
          if (!history || previous?.query !== query) return { ...data, query };
          return {
            query, messages: mergeTurns(previous.messages, data.messages),
            contacts: { ...previous.contacts, ...data.contacts },
            more: append ? data.more : previous.more
          };
        });
        older = false;
        failures = 0;
        setError('');
      } catch (err) {
        if (controller.signal.aborted) return;
        failures++;
        if (err.status === 429) {
          delay = Math.max(10000, err.retryAfter * 1000 || 30000);
          retryAt = Date.now() + delay;
          setError('Too many requests. Retrying automatically.');
        } else if (!navigator.onLine) {
          setError('Offline. Reconnecting when you’re back online.');
        } else if (failures === 1 && (!err.status || err.status >= 500)) {
          delay = 1500;
          setError('Reconnecting…');
        } else {
          setError('failed');
        }
      } finally {
        running = false;
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = setTimeout(refresh, pending && !failures ? 0 : delay);
          pending = false;
        }
      }
    }
    function refresh() {
      if (document.hidden || controller.signal.aborted) return;
      if (Date.now() < retryAt) {
        clearTimeout(timer);
        timer = setTimeout(refresh, retryAt - Date.now());
      } else load();
    }
    setLoading(true);
    setError('');
    load();
    async function connect() {
      let delay = 10000;
      try {
        await watchInbox(apiRequest, 'events?' + query, controller.signal, refresh);
      } catch (err) {
        // Polling stays active while the stream reconnects.
        delay = Math.max(delay, (err.retryAfter || 0) * 1000);
      }
      if (!controller.signal.aborted) reconnectTimer = setTimeout(connect, delay);
    }
    if (history) connect();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(reconnectTimer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [apiRequest, query, history, before, retry, paused]);

  const current = result?.query === query ? result : null;
  const items = current?.messages ?? [];
  const pager = loading ? <p className="inbox-notice" role="status">Loading…</p>
    : error ? <div className="inbox-notice" role="alert">
      {error === 'failed' ? (history ? 'Could not load messages.' : 'Could not load visitors.') : error}
      {error === 'failed' && <button className="admin-button" onClick={() => setRetry(n => n + 1)}>Retry</button>}
    </div>
    : history && current?.more ? <button className="admin-button inbox-more" onClick={() => setBefore(items.at(-1)._id)}>
      Load earlier messages
    </button> : null;
  function addReply(turn) {
    setResult(previous => previous?.query === query
      ? { ...previous, messages: mergeTurns(previous.messages, [turn]) }
      : previous);
  }
  return { items, contacts: current?.contacts ?? {}, pager, loading, addReply, total: result?.total, pageSize: result?.pageSize };
}

function ChatHistory({ items, visitor }) {
  return [...items].reverse().map((item, index, timeline) => {
    const previous = timeline[index - 1];
    const newDay = !previous || date(previous.createdAt) !== date(item.createdAt);
    const team = item.source === 'team';
    const grouped = !newDay && !previous.reply && !item.lead && !previous.lead &&
      previous.source === item.source && previous.page === item.page && previous.teamChannel === item.teamChannel &&
      new Date(item.createdAt) - new Date(previous.createdAt) < 300000;
    const sender = team ? 'You' : visitor;
    const channel = team ? (item.teamChannel === 'admin' ? 'Admin' : 'WhatsApp') : [item.page, item.source].filter(Boolean).join(' · ');
    return (
      <React.Fragment key={item._id}>
        {newDay && <time className="inbox-day" dateTime={item.createdAt}>{date(item.createdAt)}</time>}
        <article className={'inbox-bubble ' + (team ? 'from-team' : 'from-visitor') + (grouped ? ' grouped' : '')}
          aria-label={sender}>
          {!grouped && <header><strong>{sender}</strong><span>{channel}</span></header>}
          <p dir="auto">{item.message}</p>
          {item.alertStatus === 'retry' && <small>WhatsApp alert pending · Retrying automatically</small>}
          {item.alertStatus === 'failed' && <small>WhatsApp alert failed · Message saved here</small>}
          {item.lead && <details className="inbox-shared">
            <summary>Shared contact details</summary>
            <ContactCard lead={item.lead} />
          </details>}
          <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString('en-IN')}>{time(item.createdAt)}</time>
        </article>
        {item.reply && (
          <article className="inbox-bubble from-assistant">
            <header><strong>{item.mode === 'auto' ? 'Auto reply' : item.mode === 'ai' ? 'Local AI' : 'Assistant'}</strong></header>
            <p dir="auto">{item.reply}</p>
          </article>
        )}
      </React.Fragment>
    );
  });
}

function ReplyComposer({ apiRequest, thread, onSent, ready }) {
  const [draft, setDraft] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState('');
  const request = React.useRef(null);
  const input = React.useRef(null);

  React.useLayoutEffect(() => {
    const field = input.current;
    field.style.height = 'auto';
    field.style.height = Math.min(112, field.scrollHeight + 2) + 'px';
  }, [draft]);

  React.useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const panel = input.current.closest('.inbox-selected');
    if (!viewport || !panel) return;
    function fitKeyboard() {
      const covered = viewport.scale === 1 && window.innerHeight - viewport.height > 80;
      panel.classList.toggle('with-keyboard', covered);
      if (covered) {
        panel.style.setProperty('--keyboard-top', viewport.offsetTop + 'px');
        panel.style.setProperty('--chat-height', viewport.height + 'px');
      }
    }
    fitKeyboard();
    viewport.addEventListener('resize', fitKeyboard);
    viewport.addEventListener('scroll', fitKeyboard);
    return () => {
      viewport.removeEventListener('resize', fitKeyboard);
      viewport.removeEventListener('scroll', fitKeyboard);
    };
  }, []);

  async function send(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!ready || !message || sending) return;
    if (request.current?.message !== message) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const requestId = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      request.current = { thread, requestId, message };
    }
    setSending(true);
    setError('');
    input.current.focus({ preventScroll: true });
    try {
      const { turn } = await apiRequest('/api/chat/inbox/reply', {
        method: 'POST', body: JSON.stringify(request.current)
      });
      if (!turn?._id || turn.thread !== thread) throw new Error('Invalid reply response');
      onSent(turn);
      request.current = null;
      setDraft('');
    } catch (err) {
      setError(err.status === 404 ? 'Conversation no longer available.'
        : err.status === 429 ? 'Too many replies. Please wait and try again.'
        : 'Could not confirm your reply. Send again to retry.');
    } finally {
      setSending(false);
    }
  }

  return <form className="inbox-composer" onSubmit={send} aria-label="Reply to visitor">
    {error && <span role="alert">{error}</span>}
    <textarea ref={input} rows={1} maxLength={800} aria-label="Reply to visitor"
      placeholder="Reply to visitor…" value={draft} readOnly={sending}
      onChange={event => { setDraft(event.target.value); setError(''); }}
      onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event);
      }} />
    <button type="submit" disabled={!ready || sending || !draft.trim()} aria-label={sending ? 'Sending reply' : 'Send reply'}>
      <Icon name="send" /><span>{sending ? 'Sending…' : 'Send'}</span>
    </button>
  </form>;
}

function Conversation({ apiRequest, row, back, refreshing, status }) {
  const [showDetails, setShowDetails] = React.useState(false);
  const { items, contacts, pager, loading, addReply } = useInbox(apiRequest, 'thread=' + row.thread, refreshing);
  const lead = contacts[row.thread] || row.contact;
  const name = lead?.name || guest(row.thread);
  const latestIndex = items.findIndex(item => item._id === row._id);
  const count = row.count + items.slice(0, Math.max(0, latestIndex)).reduce((n, item) => n + (item.reply ? 2 : 1), 0);
  const log = React.useRef(null);
  const messages = React.useRef(null);
  const scrollOnSend = React.useRef(false);
  const previousHeight = React.useRef(0);
  const previousOldest = React.useRef(null);
  React.useLayoutEffect(() => {
    const box = log.current;
    let height = box.clientHeight;
    let pinned = true;
    function trackPosition() {
      // Ignore scroll events caused by the browser clamping a resized log.
      if (box.clientHeight === height && box.scrollHeight === previousHeight.current) {
        pinned = box.scrollHeight - height - box.scrollTop < 48;
      }
    }
    const observer = new ResizeObserver(() => {
      if (pinned) box.scrollTop = box.scrollHeight;
      height = box.clientHeight;
      previousHeight.current = box.scrollHeight;
      trackPosition();
    });
    box.addEventListener('scroll', trackPosition);
    // The text can reflow after the viewport finishes resizing.
    observer.observe(box);
    observer.observe(messages.current);
    return () => {
      box.removeEventListener('scroll', trackPosition);
      observer.disconnect();
    };
  }, []);
  React.useLayoutEffect(() => {
    const box = log.current;
    if (!box || !items.length) return;
    const oldest = items.at(-1)._id;
    if (scrollOnSend.current) {
      box.scrollTop = box.scrollHeight;
      scrollOnSend.current = false;
    } else if (previousOldest.current && previousOldest.current !== oldest && items.some(item => item._id === previousOldest.current)) {
      box.scrollTop += box.scrollHeight - previousHeight.current;
    } else if (previousHeight.current - box.clientHeight - box.scrollTop < 48) {
      box.scrollTop = box.scrollHeight;
    }
    previousOldest.current = oldest;
    previousHeight.current = box.scrollHeight;
  }, [items]);

  return (
    <section className="admin-chat-inbox inbox-conversation" aria-busy={loading}>
      <header className="inbox-toolbar">
        <button type="button" className="admin-button inbox-back" aria-label="Back to visitors" onClick={back}>
          <Icon name="arrow" /><span>Back to visitors</span>
        </button>
        <div className="inbox-identity">
          <h1 title={name}>{name}</h1>
          <Presence status={status} />
        </div>
        <button type="button" className="admin-button inbox-toggle" aria-expanded={showDetails}
          aria-controls="visitor-details" onClick={() => setShowDetails(open => !open)}>
          Details <Icon name="chevron" />
        </button>
      </header>
      <div className="inbox-detail">
        <section id="visitor-details" className={'inbox-profile' + (showDetails ? ' is-open' : '')}>
          <h2><Icon name="visitor" />Visitor details</h2>
          <dl>
            <dt>Guest ID</dt><dd className="inbox-id">{row.thread.slice(0, 8)}</dd>
            <dt>First message</dt><dd>{date(row.startedAt)} · {time(row.startedAt)}</dd>
            <dt>Last message</dt><dd>{date(items[0]?.createdAt || row.createdAt)} · {time(items[0]?.createdAt || row.createdAt)}</dd>
            {status?.lastSeen && <><dt>Last seen</dt><dd>{date(status.lastSeen)} · {time(status.lastSeen)}</dd></>}
            <dt>Messages</dt><dd>{count}</dd>
          </dl>
          {lead ? <ContactCard lead={lead} /> : <p>No contact details shared.</p>}
        </section>
        <section className="inbox-history">
          <h2><Icon name="chat" />Conversation</h2>
          <div className="inbox-log" role="region" aria-label="Chat history" tabIndex={0} ref={log}>
            <div className="inbox-messages" ref={messages}>
              {pager}
              <ChatHistory items={items} visitor={lead?.name || 'Visitor'} />
            </div>
          </div>
          <ReplyComposer apiRequest={apiRequest} thread={row.thread} ready={items.length > 0}
            onSent={turn => { scrollOnSend.current = true; addReply(turn); }} />
        </section>
      </div>
    </section>
  );
}

function Visitors({ apiRequest, leadsOnly, toggle, refreshing }) {
  const [selected, setSelected] = React.useState(null);
  const [page, setPage] = React.useState(1);
  const query = 'view=threads&page=' + page + (leadsOnly ? '&leads=1' : '');
  const { items, contacts, pager, loading, total, pageSize } = useInbox(apiRequest, query, !!selected || refreshing);
  const statuses = usePresence(apiRequest, items.map(item => item.thread));
  const pages = Math.max(1, Math.ceil(total / pageSize) || 1);
  React.useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);
  const lastButton = React.useRef(null);
  const listScroll = React.useRef(0);
  const panel = React.useRef(null);
  React.useLayoutEffect(() => {
    if (selected) {
      window.scrollTo(0, 0);
      panel.current?.querySelector('.inbox-back')?.focus({ preventScroll: true });
    } else if (lastButton.current) {
      window.scrollTo(0, listScroll.current);
      document.getElementById(lastButton.current)?.focus({ preventScroll: true });
      lastButton.current = null;
    } else if (panel.current?.getBoundingClientRect().top < 0) {
      panel.current?.scrollIntoView({ block: 'start' });
    }
  }, [selected, page]);

  if (selected) return <div className="inbox-selected" ref={panel}>
    <Conversation apiRequest={apiRequest} row={selected} back={() => setSelected(null)} refreshing={refreshing} status={statuses[selected.thread]} />
  </div>;

  return (
    <section className="admin-panel admin-chat-inbox inbox-visitors" aria-busy={loading} ref={panel}>
      <div className="admin-panel-heading">
        <div>
          <span className="admin-eyebrow">LATEST ACTIVITY</span>
          <h2>{leadsOnly ? 'Leads' : 'All visitors'}{total != null && <small className="inbox-count">{total}</small>}</h2>
        </div>
        <button className="admin-button" onClick={toggle}>{leadsOnly ? 'All visitors' : 'Leads'}</button>
      </div>
      {!!items.length && <div className="admin-table-wrap">
        <table className="admin-table inbox-table" aria-label="Visitor conversations">
          <thead><tr>
            <th>Visitor</th><th>Contact</th><th>Last message</th><th>Messages</th><th>Message time</th><th aria-label="Open chat" />
          </tr></thead>
          <tbody>{items.map(row => {
            const contact = contacts[row.thread];
            const name = contact?.name || guest(row.thread);
            return (
              <tr key={row.thread} onClick={() => {
                listScroll.current = window.scrollY;
                lastButton.current = 'visitor-' + row.thread;
                setSelected({ ...row, contact });
              }}>
                <td><button type="button" aria-label={'Open chat with ' + name}
                  id={'visitor-' + row.thread}>
                  <strong>{name}</strong>
                  <small>{contact?.name ? guest(row.thread) : contact ? 'Lead' : 'Anonymous'}{contact?.city && <span className="inbox-city"> · {contact.city}</span>}</small>
                </button><Presence status={statuses[row.thread]} /></td>
                <td>{contact ? <><strong>{contact.phone || contact.email}</strong>{contact.phone && <small>{contact.email}</small>}</> : '—'}</td>
                <td>
                  <span>{row.source === 'team' ? 'Team · ' : row.source === 'assistant' ? 'Assistant · ' : ''}{row.message}</span>
                  <small className="inbox-compact">{row.count} {row.count === 1 ? 'msg' : 'msgs'} · {date(row.createdAt)} · {time(row.createdAt)}</small>
                </td>
                <td>{row.count}</td>
                <td><time dateTime={row.createdAt}>{date(row.createdAt)}<small>{time(row.createdAt)}</small></time></td>
                <td aria-hidden="true">›</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>}
      {pager}
      {total > 0 && <nav className="inbox-pagination" aria-label="Visitor pages">
        <button type="button" className="admin-button" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span aria-live="polite">Page {page} of {pages}</span>
        <button type="button" className="admin-button" disabled={loading || page >= pages} onClick={() => setPage(page + 1)}>Next</button>
      </nav>}
      {!items.length && !pager && <div className="admin-empty">{leadsOnly ? 'No follow-up requests yet.' : 'No messages yet.'}</div>}
    </section>
  );
}

export default function ChatInbox({ apiRequest, refreshing }) {
  const [leadsOnly, setLeadsOnly] = React.useState(false);
  return <Visitors key={String(leadsOnly)} apiRequest={apiRequest} refreshing={refreshing} leadsOnly={leadsOnly} toggle={() => setLeadsOnly(!leadsOnly)} />;
}
