import { useStore, store } from '../state.js';
import type { TradeSetup } from '@trading-intel/shared';

export function Top3Cards() {
  const top3 = useStore((s) => s.top3);
  const selected = useStore((s) => s.selectedSymbol);

  if (!top3.length) {
    return (
      <div className="setup-strip">
        <div className="empty" style={{ gridColumn: '1 / -1' }}>
          Waiting for first scan cycle… <span className="mono">[{top3.length === 0 ? 'awaiting data' : 'no qualifying setups'}]</span>
        </div>
      </div>
    );
  }

  return (
    <div className="setup-strip">
      {top3.map((s) => (
        <SetupCard
          key={s.symbol}
          setup={s}
          selected={selected === s.symbol}
          onClick={() => store.selectSymbol(s.symbol)}
        />
      ))}
    </div>
  );
}

function SetupCard({
  setup,
  selected,
  onClick,
}: {
  setup: TradeSetup;
  selected: boolean;
  onClick: () => void;
}) {
  const conf = Math.round(setup.confidenceScore * 100);
  return (
    <div
      className={`setup-card ${setup.direction} ${selected ? 'selected' : ''}`}
      onClick={onClick}
    >
      <div className="setup-rank">#{setup.rank}</div>
      <div>
        <span className="setup-symbol">{setup.symbol}</span>
        <span className={`setup-direction ${setup.direction}`}>
          {setup.direction}
        </span>
      </div>
      <div className="setup-prices">
        <div className="setup-price-cell entry">
          <div className="lbl">Entry</div>
          <div className="val mono">{fmt(setup.entry)}</div>
        </div>
        <div className="setup-price-cell sl">
          <div className="lbl">Stoploss</div>
          <div className="val mono">{fmt(setup.stoploss)}</div>
          <div className="sub">{pct(setup.entry, setup.stoploss)}</div>
        </div>
        <div className="setup-price-cell t1">
          <div className="lbl">Target 1</div>
          <div className="val mono">{fmt(setup.target1)}</div>
          <div className="sub">{pct(setup.entry, setup.target1)}</div>
        </div>
        <div className="setup-price-cell t2">
          <div className="lbl">Target 2</div>
          <div className="val mono">{fmt(setup.target2)}</div>
          <div className="sub">RR {setup.riskReward.toFixed(2)}</div>
        </div>
      </div>

      <div className="confidence-meter">
        <div className="confidence-bar">
          <div className="confidence-fill" style={{ width: `${conf}%` }} />
        </div>
        <div className="confidence-label">{conf}%</div>
      </div>

      <div className="alignment-badges">
        <Badge
          name="Inst"
          agree={setup.agentAlignment.institutional !== 'neutral'}
          value={setup.agentAlignment.institutional}
        />
        <Badge
          name="Mom"
          agree={
            setup.agentAlignment.momentum === 'breaking_out' ||
            setup.agentAlignment.momentum === 'breaking_down'
          }
          value={setup.agentAlignment.momentum.replace('_', ' ')}
        />
        <Badge
          name="Str"
          agree={setup.agentAlignment.structure === 'continuation'}
          value={setup.agentAlignment.structure}
        />
        <Badge
          name="Agree"
          agree={setup.agentAlignment.agreementCount >= 2}
          value={`${setup.agentAlignment.agreementCount}/3`}
          primary
        />
      </div>
    </div>
  );
}

function Badge({
  name,
  agree,
  value,
  primary,
}: {
  name: string;
  agree: boolean;
  value: string;
  primary?: boolean;
}) {
  return (
    <span className={`alignment-badge ${agree ? 'agree' : ''}`}>
      <span className="glyph">{agree ? (primary ? '◆' : '✓') : '·'}</span>
      {name}: {value}
    </span>
  );
}

function fmt(n: number) {
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
function pct(from: number, to: number) {
  const p = ((to - from) / from) * 100;
  const sign = p >= 0 ? '+' : '';
  return `${sign}${p.toFixed(2)}%`;
}
