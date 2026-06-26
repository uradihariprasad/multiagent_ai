import { useStore } from '../state.js';
import { setModels } from '../socket.js';

export function Topbar() {
  const state = useStore((s) => s.serverState);
  const cycleCount = state.cycleCount;
  const aiEnabled = state.aiEnabled;
  const lastCycleTs = state.lastCycleTs;

  return (
    <div className="topbar">
      <div className="topbar-brand">
        <svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
          <rect width="32" height="32" rx="4" fill="#0f141b" />
          <path d="M4 22 L10 14 L16 18 L22 10 L28 14" stroke="#00d4aa" strokeWidth="2.5" fill="none" />
          <circle cx="28" cy="14" r="2" fill="#00d4aa" />
        </svg>
        Trading Intel Desk
        <span style={{ fontSize: 11, color: 'var(--text-3)', marginLeft: 6 }}>
          v0.1 · {aiEnabled ? 'AI' : 'Rule-based'}
        </span>
      </div>
      <div className="topbar-status">
        <span>
          <span className="dot green" />
          Connected · Cycle #{cycleCount}
        </span>
        <span className="mono" style={{ color: 'var(--text-2)' }}>
          last: {lastCycleTs ? new Date(lastCycleTs).toLocaleTimeString() : '—'}
        </span>
        <span className="mono" style={{ color: 'var(--text-2)' }}>
          shortlist: {state.shortlistSize}
        </span>
      </div>
      <div className="topbar-right">
        <ModelPicker
          value={state.modelChoices}
          onChange={(m) => setModels(m.agent2, m.agent1_3, m.master)}
        />
      </div>
    </div>
  );
}

function ModelPicker({
  value,
  onChange,
}: {
  value: { agent2: string; agent1_3: string; master: string };
  onChange: (v: { agent2: string; agent1_3: string; master: string }) => void;
}) {
  return (
    <details style={{ position: 'relative' }}>
      <summary
        className="btn-secondary"
        style={{ listStyle: 'none', cursor: 'pointer', userSelect: 'none' }}
      >
        Models ▾
      </summary>
      <div
        style={{
          position: 'absolute',
          right: 0,
          top: '110%',
          background: 'var(--bg-2)',
          border: '1px solid var(--line-2)',
          borderRadius: 4,
          padding: 10,
          minWidth: 320,
          zIndex: 50,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <Field
          label="Agent 2 (cheap, full universe)"
          value={value.agent2}
          onChange={(v) => onChange({ ...value, agent2: v })}
        />
        <Field
          label="Agents 1 & 3 (stronger, shortlist)"
          value={value.agent1_3}
          onChange={(v) => onChange({ ...value, agent1_3: v })}
        />
        <Field
          label="Master (strongest, ≤25 candidates)"
          value={value.master}
          onChange={(v) => onChange({ ...value, master: v })}
        />
      </div>
    </details>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <label style={{ fontSize: 10, color: 'var(--text-2)' }}>{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          background: 'var(--bg-1)',
          border: '1px solid var(--line-2)',
          color: 'var(--text-0)',
          padding: '4px 8px',
          fontFamily: 'var(--mono)',
          fontSize: 11,
          borderRadius: 3,
        }}
      />
    </div>
  );
}
