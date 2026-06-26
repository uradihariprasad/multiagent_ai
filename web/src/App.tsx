import { useEffect, useState } from 'react';
import { useStore, store } from './state.js';
import { connect, setOpenrouterKey } from './socket.js';
import { LoginScreen } from './components/LoginScreen.js';
import { Dashboard } from './components/Dashboard.js';
import { ToastStack } from './components/ToastStack.js';

export default function App() {
  const status = useStore((s) => s.serverState.status);
  const aiEnabled = useStore((s) => s.serverState.aiEnabled);

  useEffect(() => {
    connect();
    // REST polling fallback: if state stays 'awaiting_upstox' for >2s after
    // socket connect, fall back to GET /api/state.
    const t = setTimeout(async () => {
      try {
        const r = await fetch('/api/state');
        if (r.ok) {
          const j = await r.json();
          if (j?.status) store.setServerState(j);
        }
      } catch {
        // ignore
      }
    }, 2000);
    return () => clearTimeout(t);
  }, []);

  const authenticated = status === 'ready' || status === 'error';
  return (
    <>
      {authenticated ? <Dashboard /> : <LoginScreen />}
      <AIStatusBanner aiEnabled={aiEnabled} status={status} />
      <ToastStack />
    </>
  );
}

function AIStatusBanner({
  aiEnabled,
  status,
}: {
  aiEnabled: boolean;
  status: string;
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (aiEnabled) return null;
  if (status !== 'ready') return null;

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const r = await setOpenrouterKey(key.trim());
      if (!r.ok) setErr(r.message ?? 'Failed');
      else {
        setKey('');
        setOpen(false);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 12,
        left: 12,
        zIndex: 998,
      }}
    >
      <div className="banner warn" style={{ cursor: 'pointer' }} onClick={() => setOpen(true)}>
        <span className="dot gray" />
        AI analysis disabled — click to add an OpenRouter key.
      </div>
      {open && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 999,
          }}
          onClick={() => setOpen(false)}
        >
          <div
            className="login-card"
            style={{ width: 420 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="login-brand">
              <svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
                <rect width="32" height="32" rx="4" fill="#0f141b" />
                <path d="M4 22 L10 14 L16 18 L22 10 L28 14" stroke="#00d4aa" strokeWidth="2.5" fill="none" />
              </svg>
              <h1>Enable AI Synthesis</h1>
            </div>
            <p className="login-subtitle">
              Add your OpenRouter key to enable deep reasoning across all four agents.
              The Upstox token is preserved.
            </p>
            {err && <div className="form-error">{err}</div>}
            <div className="form-row">
              <label>OpenRouter API Key</label>
              <input
                type="password"
                placeholder="sk-or-v1-…"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                autoFocus
              />
              <span className="hint">
                Get one at{' '}
                <a href="https://openrouter.ai" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>
                  openrouter.ai
                </a>
                . Stored in process memory only — never written to disk.
              </span>
            </div>
            <button className="btn-primary" onClick={submit} disabled={busy || !key.trim()}>
              {busy ? 'Enabling…' : 'Enable AI'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
