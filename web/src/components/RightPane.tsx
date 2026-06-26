import { useState } from 'react';
import { useStore } from '../state.js';
import type { TradeSetup } from '@trading-intel/shared';

type Tab = 'reasoning' | 'universe' | 'notifications';

export function RightPane() {
  const [tab, setTab] = useState<Tab>('reasoning');
  return (
    <div className="right-pane">
      <div className="tabs">
        <button className={tab === 'reasoning' ? 'active' : ''} onClick={() => setTab('reasoning')}>
          Reasoning
        </button>
        <button className={tab === 'universe' ? 'active' : ''} onClick={() => setTab('universe')}>
          Universe
        </button>
        <button className={tab === 'notifications' ? 'active' : ''} onClick={() => setTab('notifications')}>
          Notifications
        </button>
      </div>
      <div className="tab-content">
        {tab === 'reasoning' && <ReasoningTab />}
        {tab === 'universe' && <UniverseTab />}
        {tab === 'notifications' && <NotificationsTab />}
      </div>
    </div>
  );
}

function ReasoningTab() {
  const selected = useStore((s) => s.selectedSymbol);
  const top3 = useStore((s) => s.top3);
  const setup = top3.find((s) => s.symbol === selected);

  if (!setup) {
    return <div className="empty">No setup selected. Click a card above.</div>;
  }

  return (
    <div>
      <Header setup={setup} />
      <div className="reasoning-trail">{setup.reasoningSummary}</div>
      <div className="factors-block">
        <h4>Agent 1 — Option Chain / Institutional</h4>
        {factorRows(setup.factorTrace.agent1)}
        <h4>Agent 2 — Momentum / Breakout</h4>
        {factorRows(setup.factorTrace.agent2)}
        <h4>Agent 3 — Structure / MTF</h4>
        {factorRows(setup.factorTrace.agent3)}
      </div>
    </div>
  );
}

function Header({ setup }: { setup: TradeSetup }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 18, fontWeight: 600 }}>{setup.symbol}</span>
        <span className={`setup-direction ${setup.direction}`}>{setup.direction}</span>
        <span style={{ marginLeft: 'auto', fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--text-2)' }}>
          {setup.timestamp ? new Date(setup.timestamp).toLocaleTimeString() : '—'}
        </span>
      </div>
      <div style={{ marginTop: 6, fontSize: 11, color: 'var(--text-2)' }}>
        Confidence{' '}
        <span className="mono" style={{ color: 'var(--accent)' }}>
          {(setup.confidenceScore * 100).toFixed(0)}%
        </span>{' '}
        · Agreement{' '}
        <span className="mono" style={{ color: 'var(--text-0)' }}>
          {setup.agentAlignment.agreementCount}/3
        </span>{' '}
        · RR{' '}
        <span className="mono" style={{ color: 'var(--text-0)' }}>
          {setup.riskReward.toFixed(2)}
        </span>
      </div>
    </div>
  );
}

function factorRows(factors: Record<string, string>) {
  return (
    <div>
      {Object.entries(factors).map(([k, v]) => (
        <div key={k} className="factor-row">
          <span className="k">{k}</span>
          <span className="v">{v}</span>
        </div>
      ))}
    </div>
  );
}

function UniverseTab() {
  const universe = useStore((s) => s.universe);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);

  // Lazy-load the full universe via REST for the table view.
  if (rows.length === 0 && typeof fetch !== 'undefined') {
    void fetch('/api/universe')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.symbols) setRows(j.symbols);
      });
  }

  const shortlistSet = new Set((universe?.shortlist ?? []).map((s) => s.symbol));

  return (
    <table className="universe-table">
      <thead>
        <tr>
          <th style={{ textAlign: 'left' }}>Symbol</th>
          <th>LTP</th>
          <th>Δ%</th>
          <th>Vol</th>
          <th>Vol×</th>
          <th>ΔOI%</th>
          <th>VWAP</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const sym = String(r.symbol);
          const volX = Number(r.avgVolume20d) > 0
            ? Number(r.volume) / Number(r.avgVolume20d)
            : 1;
          const chg = Number(r.priceChangePct);
          return (
            <tr key={sym}>
              <td>
                {sym}
                {shortlistSet.has(sym) && (
                  <span style={{ color: 'var(--accent)', marginLeft: 6, fontSize: 10 }}>★</span>
                )}
              </td>
              <td>{Number(r.ltp).toFixed(2)}</td>
              <td className={chg >= 0 ? 'num-up' : 'num-down'}>
                {chg >= 0 ? '+' : ''}{chg.toFixed(2)}
              </td>
              <td>{Math.round(Number(r.volume) / 1000)}k</td>
              <td style={{ color: volX >= 1.5 ? 'var(--accent)' : 'var(--text-2)' }}>
                {volX.toFixed(2)}×
              </td>
              <td className={Number(r.oiChangePct) >= 0 ? 'num-up' : 'num-down'}>
                {Number(r.oiChangePct).toFixed(1)}
              </td>
              <td>{Number(r.vwap).toFixed(2)}</td>
            </tr>
          );
        })}
        {rows.length === 0 && (
          <tr>
            <td colSpan={7}>
              <div className="empty">Loading universe…</div>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function NotificationsTab() {
  const notifications = useStore((s) => s.notifications);
  if (!notifications.length) {
    return <div className="empty">No notifications yet.</div>;
  }
  return (
    <div className="notify-list">
      {notifications.map((n, i) => (
        <div key={i} className={`notify-item ${n.kind}`}>
          <div className="ts">
            {new Date(n.ts).toLocaleTimeString()} · <em>{n.kind.replace(/_/g, ' ')}</em>
          </div>
          <div>{n.message}</div>
        </div>
      ))}
    </div>
  );
}
