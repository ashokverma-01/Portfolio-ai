import React from 'react';
import { Icon } from './AdminUI.jsx';

const labels = {
  connected: 'Connected', connecting: 'Connecting…', offline: 'Offline',
  pairing: 'Waiting for scan', unlinked: 'Not linked', failed: 'Could not connect',
  disconnecting: 'Signing out…'
};

export default function WhatsAppPanel({ apiRequest }) {
  const [info, setInfo] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [confirm, setConfirm] = React.useState(null);
  const [error, setError] = React.useState('');
  const current = React.useRef(null);
  const timer = React.useRef(null);
  const request = React.useCallback(async function load(action = '', payload) {
    clearTimeout(timer.current);
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const write = Boolean(action);
    setBusy(write);
    let delay = 15000;
    try {
      const data = await apiRequest('/api/whatsapp' + action, {
        signal: controller.signal, cache: 'no-store',
        ...(write && { method: 'POST', body: JSON.stringify(payload || {}) })
      });
      if (controller.signal.aborted) return;
      if (!labels[data.state]) throw new Error('WhatsApp service unavailable.');
      setInfo(data);
      setError('');
      if (['pairing', 'connecting', 'disconnecting'].includes(data.state)) delay = 2000;
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err.message || 'Could not check WhatsApp.');
      setInfo(null);
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        timer.current = setTimeout(() => load(), delay);
      }
    }
  }, [apiRequest]);
  React.useEffect(() => {
    request();
    return () => { current.current?.abort(); clearTimeout(timer.current); };
  }, [request]);

  const connected = info?.state === 'connected';
  const pairing = info?.state === 'pairing';
  const confirmHere = connected && confirm?.id === info.linkId;
  const change = confirm?.change;
  return <section className="admin-panel wa-panel" aria-label="WhatsApp account">
    <div className="admin-panel-heading">
      <div>
        <span className="admin-eyebrow">TEAM CHAT</span>
        <h2>WhatsApp account</h2>
      </div>
      <button type="button" className="admin-icon-button" onClick={() => request()} disabled={busy}
        aria-label="Refresh WhatsApp status"><Icon name="refresh" /></button>
    </div>
    {error && <div role="alert" className="admin-alert is-error">{error}</div>}
    {!error && <div className="wa-status" role="status" data-connected={connected}>
      <i />{info ? labels[info.state] : 'Checking connection…'}{info?.account && <strong>{info.account}</strong>}
    </div>}
    {connected && <>
      <p>New visitor messages go to {info.recipient ? 'the configured recipient ' + info.recipient : 'your WhatsApp self-chat'}. Use Reply on a guest message to answer that visitor on the website.</p>
      {confirmHere ? <div className="wa-confirm" role="group" aria-label="Confirm WhatsApp logout">
        <strong>Log out WhatsApp {info.account}?</strong>
        <p>Alerts and replies will stop for this number. Saved chats stay in the inbox. {change && 'A new QR code will appear after logout.'}</p>
        <div className="wa-actions">
          <button className="admin-button" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
          <button className="admin-button wa-danger" disabled={busy} onClick={() => {
            setConfirm(null);
            request('/logout', { linkId: info.linkId, confirm: true, changeNumber: change });
          }}>{change ? 'Log out & show QR' : 'Confirm logout'}</button>
        </div>
      </div> : <div className="wa-actions">
        <button className="admin-button is-primary" disabled={busy} onClick={() => setConfirm({ id: info.linkId, change: true })}>Log out & change number</button>
        <button className="admin-button" disabled={busy} onClick={() => setConfirm({ id: info.linkId, change: false })}>Log out WhatsApp</button>
      </div>}
    </>}
    {info && !connected && <>
      {pairing && (info.qr && info.expiresAt > Date.now()
        ? <img className="wa-qr" alt="Private WhatsApp pairing QR code" src={info.qr} />
        : <p>Preparing your private QR code…</p>)}
      {info.state === 'offline' ? <p>Reconnect the existing account to manage it.</p> : <ol>
        <li>Open WhatsApp on the phone you want to connect.</li>
        <li>Go to Linked devices and tap Link a device.</li>
        <li>Scan the code here. Keep the QR code private.</li>
      </ol>}
      <div className="wa-actions">
        {pairing ? <button className="admin-button" disabled={busy} onClick={() => request('/cancel')}>Cancel pairing</button>
          : <button className="admin-button is-primary" disabled={busy || ['disconnecting','connecting'].includes(info.state)}
            onClick={() => request('/connect')}>{info.state === 'offline' ? 'Reconnect' : 'Connect WhatsApp'}</button>}
      </div>
    </>}
    {info?.recipient && <p>Alerts use the server destination {info.recipient}. Changing the linked phone keeps this destination.</p>}
  </section>;
}
