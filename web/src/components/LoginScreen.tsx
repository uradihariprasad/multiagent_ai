import { useState } from 'react';
import { submitCreds, requestNotificationPermission } from '../socket.js';

export function LoginScreen() {
  const [upstox, setUpstox] = useState('');
  const [openrouter, setOpenrouter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!upstox.trim()) {
      setError('Upstox access token is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const resp = await submitCreds(upstox.trim(), openrouter.trim());
      if (!resp.ok) {
        setError(resp.message ?? 'Failed to authenticate.');
      } else {
        requestNotificationPermission();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={onSubmit}>
        <div className="login-brand">
          <svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
            <rect width="32" height="32" rx="4" fill="#0f141b" />
            <path d="M4 22 L10 14 L16 18 L22 10 L28 14" stroke="#00d4aa" strokeWidth="2.5" fill="none" />
            <circle cx="28" cy="14" r="2" fill="#00d4aa" />
          </svg>
          <h1>Trading Intel</h1>
        </div>
        <p className="login-subtitle">
          Multi-Agent AI Trading Intelligence — NSE F&amp;O intraday desk.
          <br />
          <span style={{ color: 'var(--warn)' }}>
            Live Upstox data only — no synthetic / demo / mock data is ever shown.
          </span>
        </p>

        {error && <div className="form-error">{error}</div>}

        <div className="form-row">
          <label htmlFor="upstox">
            Upstox API Access Token<span className="req">*</span>
          </label>
          <input
            id="upstox"
            type="password"
            placeholder="eyJ…"
            value={upstox}
            onChange={(e) => setUpstox(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <span className="hint">
            From{' '}
            <a
              href="https://api.upstox.com/"
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--accent)' }}
            >
              Upstox Developer Console
            </a>
            . Live data only — never stored, logged, or returned to the browser.
          </span>
        </div>

        <div className="form-row">
          <label htmlFor="openrouter">
            OpenRouter API Key<span className="opt">(optional)</span>
          </label>
          <input
            id="openrouter"
            type="password"
            placeholder="sk-or-v1-…"
            value={openrouter}
            onChange={(e) => setOpenrouter(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <span className="hint">
            Enables AI synthesis across all four agents. Without it, falls back to
            rule-based outputs.
          </span>
        </div>

        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? 'Authenticating…' : 'Connect to Desk'}
        </button>

        <div className="security-note">
          <strong>Security:</strong> Tokens live in process memory only, are never
          written to disk or logs, and never appear in the browser (even masked).
          Restart the server to clear.
        </div>
      </form>
    </div>
  );
}
