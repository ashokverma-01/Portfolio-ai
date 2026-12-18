import React from 'react';
import { Icon } from './AdminUI.jsx';

export default function LoginScreen({ onLogin, busy, error }) {
  const [value, setValue] = React.useState('');
  const [showKey, setShowKey] = React.useState(false);
  return <main className="admin-login-shell">
    <div className="admin-login-grid" aria-hidden="true" />
    <form className="admin-login-card" aria-busy={busy} onSubmit={(event) => {
      event.preventDefault();
      if (!busy && value.trim()) onLogin(value);
    }}>
      <div className="admin-brand"><span className="admin-brand-mark">AV</span><span>SOFTWARE <i>/ CONTROL</i></span></div>
      <div className="admin-login-kicker"><span /> PRIVATE ADMIN ACCESS</div>
      <h1>Control <em>room.</em></h1>
      <p>Sign in with your admin key to manage the portfolio.</p>
      <div className="admin-field">
        <label htmlFor="admin-key">ADMIN API KEY</label>
        <div className="admin-key-input">
          <input id="admin-key" value={value} readOnly={busy} onChange={(event) => setValue(event.target.value)}
            type={showKey ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none"
            autoCorrect="off" spellCheck={false} placeholder="Enter your private key"
            autoFocus={window.matchMedia('(hover: hover) and (pointer: fine)').matches} />
          <button type="button" onClick={() => setShowKey((current) => !current)}
            aria-label={showKey ? 'Hide admin key' : 'Show admin key'}>{showKey ? 'HIDE' : 'SHOW'}</button>
        </div>
      </div>
      {error && <div className="admin-alert is-error" role="alert">{error}</div>}
      <button className="admin-button is-primary admin-login-submit" type="submit" disabled={busy || !value.trim()}>{busy ? 'CHECKING KEY…' : 'ENTER CONTROL ROOM'} <Icon name="arrow" /></button>
      <div className="admin-login-foot"><span>SERVER-VERIFIED ACCESS</span><span>AV / 01</span></div>
    </form>
  </main>;
}
