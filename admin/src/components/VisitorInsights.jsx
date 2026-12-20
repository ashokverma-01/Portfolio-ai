import React from 'react';

function formatDuration(sec = 0) {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}m ${rem}s` : `${m}m`;
}

function formatTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const PAGE_SIZE = 10;

export default function VisitorInsights({ apiRequest }) {
  const [data, setData] = React.useState({ summary: null, sessions: [] });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [onlyReturning, setOnlyReturning] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [selected, setSelected] = React.useState(null);
  const [isMobile, setIsMobile] = React.useState(() => typeof window !== 'undefined' && window.innerWidth <= 720);

  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 720px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = onlyReturning ? '?returning=true&limit=200' : '?limit=200';
      const res = await apiRequest(`/api/analytics/visitors${qs}`);
      setData({ summary: res.summary || null, sessions: res.sessions || [] });
      setPage(1);
    } catch (e) {
      setError(e.message || 'Could not load visitor insights.');
    } finally {
      setLoading(false);
    }
  }, [apiRequest, onlyReturning]);

  React.useEffect(() => { void load(); }, [load]);

  async function clearLogs() {
    if (!window.confirm('Clear all visitor analytics logs?')) return;
    try {
      await apiRequest('/api/analytics/visitors', { method: 'DELETE' });
      void load();
    } catch (e) {
      setError(e.message || 'Could not clear logs.');
    }
  }

  const summary = data.summary;
  const totalPages = Math.max(1, Math.ceil(data.sessions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleSessions = data.sessions.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section className="admin-panel admin-content-panel" style={{ display: 'grid', gap: '1.25rem', minWidth: 0 }}>
      <div className="admin-panel-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <span className="admin-eyebrow">TRAFFIC &amp; LEADS</span>
          <h2>Visitor Insights</h2>
          <p style={{ opacity: 0.7, fontSize: '0.85rem', margin: '0.2rem 0 0' }}>
            Anonymous page views, traffic sources, location, device &amp; returning visitor history.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={onlyReturning ? 'admin-button is-primary' : 'admin-button'}
            onClick={() => setOnlyReturning((v) => !v)}
          >
            {onlyReturning ? 'Showing Returning' : 'All Visitors'}
          </button>
          <button type="button" className="admin-button" onClick={load} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button type="button" className="admin-button" onClick={clearLogs}>
            Clear
          </button>
        </div>
      </div>

      {error && <div role="alert" className="admin-alert is-error">{error}</div>}

      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap: '0.65rem' }}>
          <div className="admin-stat-card" style={{ padding: '0.9rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: '0.75rem', opacity: 0.65 }}>TOTAL SESSIONS</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{summary.totalSessions}</div>
          </div>
          <div className="admin-stat-card" style={{ padding: '0.9rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: '0.75rem', opacity: 0.65 }}>UNIQUE VISITORS</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{summary.uniqueVisitors}</div>
          </div>
          <div className="admin-stat-card" style={{ padding: '0.9rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: '0.75rem', opacity: 0.65 }}>RETURNING VISITS</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{summary.returningVisitors}</div>
          </div>
          <div className="admin-stat-card" style={{ padding: '0.9rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: '0.75rem', opacity: 0.65 }}>TOP SOURCE</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 600, marginTop: '0.25rem' }}>
              {summary.topSources?.[0]?._id || 'Direct'}
            </div>
          </div>
        </div>
      )}

      {summary && (summary.topPages?.length > 0 || summary.topEvents?.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.75rem' }}>
          <div style={{ padding: '0.9rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: '0.75rem', opacity: 0.65, marginBottom: '0.5rem' }}>TOP PAGES</div>
            {summary.topPages.map((p) => (
              <div key={p._id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', padding: '0.2rem 0' }}>
                <span>{p._id}</span>
                <span style={{ opacity: 0.75 }}>{p.views} views · avg {formatDuration(p.avgDuration)}</span>
              </div>
            ))}
          </div>
          <div style={{ padding: '0.9rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: '0.75rem', opacity: 0.65, marginBottom: '0.5rem' }}>PROJECT / CTA CLICKS</div>
            {summary.topEvents?.length ? summary.topEvents.map((ev) => (
              <div key={ev._id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', padding: '0.2rem 0' }}>
                <span>{ev._id}</span>
                <span style={{ opacity: 0.75 }}>{ev.count}x</span>
              </div>
            )) : <div style={{ fontSize: '0.85rem', opacity: 0.6 }}>No project clicks recorded yet.</div>}
          </div>
        </div>
      )}

      {!loading && data.sessions.length === 0 ? (
        <div style={{ padding: '1.5rem', textAlign: 'center', opacity: 0.65 }}>
          No visitor sessions recorded yet. Open your portfolio site to start tracking.
        </div>
      ) : isMobile ? (
        <div style={{ display: 'grid', gap: '0.65rem' }}>
          {visibleSessions.map((s) => (
            <button
              key={s._id || s.sessionId}
              type="button"
              onClick={() => setSelected(s)}
              style={{
                textAlign: 'left',
                padding: '0.85rem 1rem',
                borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.02)',
                color: 'inherit',
                display: 'grid',
                gap: '0.35rem',
                cursor: 'pointer'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <strong>{String(s.visitorId).slice(0, 8)}</strong>
                  <span style={{
                    fontSize: '0.68rem',
                    padding: '0.12rem 0.45rem',
                    borderRadius: '999px',
                    background: s.isReturning ? 'rgba(56, 189, 248, 0.16)' : 'rgba(34, 197, 94, 0.16)',
                    color: s.isReturning ? '#38bdf8' : '#4ade80'
                  }}>
                    {s.isReturning ? `Returning #${s.visitCount}` : 'New'}
                  </span>
                </div>
                <span style={{ fontSize: '0.75rem', opacity: 0.65 }}>{formatDuration(s.totalDurationSec)}</span>
              </div>
              <div style={{ fontSize: '0.78rem', opacity: 0.8 }}>
                {s.source || 'Direct'} · {s.location?.city || 'Unknown'}, {s.location?.country || 'Unknown'}
              </div>
              <div style={{ fontSize: '0.75rem', opacity: 0.65, display: 'flex', justifyContent: 'space-between' }}>
                <span>{s.device?.type} · {s.device?.os} · {s.device?.browser}</span>
                <span>{formatTime(s.lastSeenAt)}</span>
              </div>
              <div style={{ fontSize: '0.74rem', color: '#38bdf8', marginTop: '0.15rem' }}>Tap for full details →</div>
            </button>
          ))}
        </div>
      ) : (
        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', minWidth: 0, width: '100%', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.03)', fontSize: '0.72rem', letterSpacing: '0.06em', opacity: 0.75 }}>
                <th style={{ padding: '0.75rem 0.9rem' }}>VISITOR</th>
                <th style={{ padding: '0.75rem 0.9rem' }}>SOURCE</th>
                <th style={{ padding: '0.75rem 0.9rem' }}>LOCATION</th>
                <th style={{ padding: '0.75rem 0.9rem' }}>DEVICE</th>
                <th style={{ padding: '0.75rem 0.9rem' }}>PAGES &amp; CLICKS</th>
                <th style={{ padding: '0.75rem 0.9rem' }}>STAYED</th>
                <th style={{ padding: '0.75rem 0.9rem' }}>LAST SEEN</th>
              </tr>
            </thead>
            <tbody>
              {visibleSessions.map((s) => (
                <tr
                  key={s._id || s.sessionId}
                  onClick={() => setSelected(s)}
                  style={{ borderBottom: '1px solid rgba(255,255,255,0.06)', verticalAlign: 'top', cursor: 'pointer' }}
                >
                  <td style={{ padding: '0.75rem 0.9rem', whiteSpace: 'nowrap' }}>
                    <div style={{ fontWeight: 600 }}>{String(s.visitorId).slice(0, 8)}</div>
                    <span style={{
                      display: 'inline-block',
                      marginTop: '0.25rem',
                      fontSize: '0.7rem',
                      padding: '0.12rem 0.45rem',
                      borderRadius: '999px',
                      background: s.isReturning ? 'rgba(56, 189, 248, 0.16)' : 'rgba(34, 197, 94, 0.16)',
                      color: s.isReturning ? '#38bdf8' : '#4ade80'
                    }}>
                      {s.isReturning ? `Returning #${s.visitCount}` : 'New'}
                    </span>
                  </td>
                  <td style={{ padding: '0.75rem 0.9rem', whiteSpace: 'nowrap' }}>{s.source || 'Direct'}</td>
                  <td style={{ padding: '0.75rem 0.9rem', minWidth: '140px' }}>
                    <div>{s.location?.city || 'Unknown'}, {s.location?.country || 'Unknown'}</div>
                    {s.location?.isp && <div style={{ fontSize: '0.73rem', opacity: 0.6 }}>{s.location.isp}</div>}
                  </td>
                  <td style={{ padding: '0.75rem 0.9rem', minWidth: '150px' }}>
                    <div>{s.device?.type} · {s.device?.os}</div>
                    <div style={{ fontSize: '0.73rem', opacity: 0.6 }}>{s.device?.browser}{s.device?.screen ? ` (${s.device.screen})` : ''}</div>
                  </td>
                  <td style={{ padding: '0.75rem 0.9rem', minWidth: '220px', maxWidth: '340px' }}>
                    {s.pages?.length > 0 && (
                      <div style={{ opacity: 0.85, lineHeight: 1.45 }}>
                        {s.pages.map((p) => `${p.path} (${formatDuration(p.durationSec)})`).join(' → ')}
                      </div>
                    )}
                    {s.events?.length > 0 && (
                      <div style={{ fontSize: '0.75rem', color: '#93c5fd', marginTop: '0.25rem' }}>
                        Clicks: {s.events.map((ev) => ev.label).join(', ')}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '0.75rem 0.9rem', whiteSpace: 'nowrap' }}>{formatDuration(s.totalDurationSec)}</td>
                  <td style={{ padding: '0.75rem 0.9rem', whiteSpace: 'nowrap', opacity: 0.75 }}>{formatTime(s.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.sessions.length > PAGE_SIZE && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.8rem', opacity: 0.7 }}>
            Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, data.sessions.length)} of {data.sessions.length}
          </span>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button type="button" className="admin-button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Prev
            </button>
            <span style={{ fontSize: '0.82rem', opacity: 0.85 }}>Page {safePage} / {totalPages}</span>
            <button type="button" className="admin-button" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
              Next
            </button>
          </div>
        </div>
      )}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelected(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 1000,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: '540px', maxHeight: '85vh', overflowY: 'auto',
              background: '#0b1018', border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: '14px', padding: '1.25rem', display: 'grid', gap: '0.9rem'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.72rem', opacity: 0.6 }}>VISITOR DETAILS</div>
                <h3 style={{ margin: '0.15rem 0 0' }}>Visitor {String(selected.visitorId).slice(0, 8)}</h3>
              </div>
              <button type="button" className="admin-button" onClick={() => setSelected(null)}>Close</button>
            </div>
            <div style={{ display: 'grid', gap: '0.45rem', fontSize: '0.85rem', opacity: 0.9 }}>
              <div><strong>Status:</strong> {selected.isReturning ? `Returning (Visit #${selected.visitCount})` : 'New Visitor'}</div>
              <div><strong>Source:</strong> {selected.source || 'Direct'}{selected.referrer ? ` (${selected.referrer})` : ''}</div>
              <div><strong>Location:</strong> {selected.location?.city || 'Unknown'}, {selected.location?.country || 'Unknown'}{selected.location?.isp ? ` · ${selected.location.isp}` : ''}</div>
              <div><strong>Device:</strong> {selected.device?.type} · {selected.device?.os} · {selected.device?.browser}{selected.device?.screen ? ` (${selected.device.screen})` : ''}</div>
              <div><strong>Total Stayed:</strong> {formatDuration(selected.totalDurationSec)}</div>
              <div><strong>Last Seen:</strong> {formatTime(selected.lastSeenAt)}</div>
            </div>
            {selected.pages?.length > 0 && (
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '0.75rem' }}>
                <div style={{ fontSize: '0.75rem', opacity: 0.65, marginBottom: '0.4rem' }}>PAGES VISITED</div>
                <div style={{ display: 'grid', gap: '0.3rem', fontSize: '0.82rem' }}>
                  {selected.pages.map((p, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{p.path}</span>
                      <span style={{ opacity: 0.7 }}>{formatDuration(p.durationSec)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {selected.events?.length > 0 && (
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '0.75rem' }}>
                <div style={{ fontSize: '0.75rem', opacity: 0.65, marginBottom: '0.4rem' }}>PROJECT / CTA CLICKS</div>
                <div style={{ display: 'grid', gap: '0.25rem', fontSize: '0.82rem', color: '#93c5fd' }}>
                  {selected.events.map((ev, i) => <div key={i}>• {ev.label}</div>)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
