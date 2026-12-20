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

export default function VisitorInsights({ apiRequest }) {
  const [data, setData] = React.useState({ summary: null, sessions: [] });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [onlyReturning, setOnlyReturning] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = onlyReturning ? '?returning=true' : '';
      const res = await apiRequest(`/api/analytics/visitors${qs}`);
      setData({ summary: res.summary || null, sessions: res.sessions || [] });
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

  return (
    <section className="admin-panel admin-content-panel" style={{ display: 'grid', gap: '1.25rem' }}>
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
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

      <div style={{ display: 'grid', gap: '0.65rem' }}>
        {!loading && data.sessions.length === 0 && (
          <div style={{ padding: '1.5rem', textAlign: 'center', opacity: 0.65 }}>
            No visitor sessions recorded yet. Open your portfolio site to start tracking.
          </div>
        )}
        {data.sessions.map((s) => (
          <div
            key={s._id || s.sessionId}
            style={{
              padding: '0.9rem 1rem',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.02)',
              display: 'grid',
              gap: '0.45rem'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>Visitor {String(s.visitorId).slice(0, 8)}</strong>
                <span style={{
                  fontSize: '0.72rem',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '999px',
                  background: s.isReturning ? 'rgba(56, 189, 248, 0.16)' : 'rgba(34, 197, 94, 0.16)',
                  color: s.isReturning ? '#38bdf8' : '#4ade80'
                }}>
                  {s.isReturning ? `Returning · Visit #${s.visitCount}` : 'New Visitor'}
                </span>
                <span style={{ fontSize: '0.78rem', opacity: 0.75 }}>Source: <strong>{s.source}</strong></span>
              </div>
              <span style={{ fontSize: '0.78rem', opacity: 0.65 }}>
                {formatTime(s.lastSeenAt)} · Stayed {formatDuration(s.totalDurationSec)}
              </span>
            </div>

            <div style={{ fontSize: '0.82rem', opacity: 0.8, display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
              <span>
                Location: {s.location?.city || 'Unknown'}, {s.location?.country || 'Unknown'}
                {s.location?.isp ? ` (${s.location.isp})` : ''}
              </span>
              <span>
                Device: {s.device?.type} · {s.device?.os} · {s.device?.browser}
                {s.device?.screen ? ` (${s.device.screen})` : ''}
              </span>
            </div>

            {s.pages?.length > 0 && (
              <div style={{ fontSize: '0.8rem', opacity: 0.85 }}>
                Pages: {s.pages.map((p, i) => `${p.path} (${formatDuration(p.durationSec)})`).join(' → ')}
              </div>
            )}

            {s.events?.length > 0 && (
              <div style={{ fontSize: '0.8rem', color: '#93c5fd' }}>
                Clicks: {s.events.map((ev) => ev.label).join(', ')}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
