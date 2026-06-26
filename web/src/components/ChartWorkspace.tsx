import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state.js';
import {
  createChart,
  ColorType,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type IPriceLine,
  type Time,
} from 'lightweight-charts';
import type { SymbolSnapshot, TradeSetup } from '@trading-intel/shared';

type Interval = '3m' | '5m';

export function ChartWorkspace() {
  const selected = useStore((s) => s.selectedSymbol);
  const top3 = useStore((s) => s.top3);
  const [interval, setInterval] = useState<Interval>('3m');
  const [snap, setSnap] = useState<SymbolSnapshot | null>(null);

  // Fetch snapshot whenever selection changes.
  useEffect(() => {
    if (!selected) {
      setSnap(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/snapshot/${encodeURIComponent(selected)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled) return;
        setSnap(j as SymbolSnapshot | null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const setup = top3.find((s) => s.symbol === selected) ?? null;

  return (
    <div className="chart-workspace">
      <Toolbar symbol={selected} interval={interval} setInterval={setInterval} snap={snap} />
      <Chart snap={snap} setup={setup} interval={interval} />
    </div>
  );
}

function Toolbar({
  symbol,
  interval,
  setInterval,
  snap,
}: {
  symbol: string | null;
  interval: Interval;
  setInterval: (i: Interval) => void;
  snap: SymbolSnapshot | null;
}) {
  const chg = snap?.priceChangePct ?? 0;
  return (
    <div className="chart-toolbar">
      <span className="symbol">{symbol ?? '—'}</span>
      {snap && (
        <>
          <span className="ltp mono">{snap.ltp.toFixed(2)}</span>
          <span
            className="chg mono"
            style={{
              background: chg >= 0 ? 'rgba(0,212,170,0.12)' : 'rgba(255,90,106,0.12)',
              color: chg >= 0 ? 'var(--long)' : 'var(--short)',
            }}
          >
            {chg >= 0 ? '▲' : '▼'} {chg.toFixed(2)}%
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
            VWAP <span className="mono" style={{ color: 'var(--text-1)' }}>{snap.vwap.toFixed(2)}</span>
          </span>
        </>
      )}
      <div style={{ flex: 1 }} />
      <div className="seg">
        <button className={interval === '3m' ? 'active' : ''} onClick={() => setInterval('3m')}>
          3m
        </button>
        <button className={interval === '5m' ? 'active' : ''} onClick={() => setInterval('5m')}>
          5m
        </button>
      </div>
    </div>
  );
}

function Chart({
  snap,
  setup,
  interval,
}: {
  snap: SymbolSnapshot | null;
  setup: TradeSetup | null;
  interval: Interval;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  // Init chart once.
  useEffect(() => {
    if (!hostRef.current) return;
    const chart = createChart(hostRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#0a0e14' },
        textColor: '#b8c4d6',
        fontFamily: 'JetBrains Mono, monospace',
      },
      grid: {
        vertLines: { color: '#1a2230' },
        horzLines: { color: '#1a2230' },
      },
      rightPriceScale: { borderColor: '#1f2a39' },
      timeScale: { borderColor: '#1f2a39', timeVisible: true, secondsVisible: false },
      crosshair: { mode: 1 },
      autoSize: true,
    });
    const series = chart.addCandlestickSeries({
      upColor: '#00d4aa',
      downColor: '#ff5a6a',
      borderUpColor: '#00d4aa',
      borderDownColor: '#ff5a6a',
      wickUpColor: '#00d4aa',
      wickDownColor: '#ff5a6a',
    });
    chartRef.current = chart;
    seriesRef.current = series;
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  // Update candles when interval or snap changes.
  useEffect(() => {
    if (!seriesRef.current || !snap) return;
    const candles = interval === '3m' ? snap.candles3m : snap.candles5m;
    seriesRef.current.setData(
      candles.map((c) => ({
        time: (Math.floor(c.t / 1000)) as Time,
        open: c.o,
        high: c.h,
        low: c.l,
        close: c.c,
      }))
    );
  }, [snap, interval]);

  // Update S/R + entry/SL/target lines.
  useEffect(() => {
    if (!seriesRef.current || !snap) return;
    const series = seriesRef.current;
    const lines: IPriceLine[] = [];

    // Dynamic support (green/teal dashed)
    for (const lvl of setup?.dynamicSupport ?? []) {
      lines.push(
        series.createPriceLine({
          price: lvl,
          color: '#00d4aa',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'S',
        })
      );
    }
    // Dynamic resistance (red dashed)
    for (const lvl of setup?.dynamicResistance ?? []) {
      lines.push(
        series.createPriceLine({
          price: lvl,
          color: '#ff5a6a',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'R',
        })
      );
    }
    // VWAP
    if (snap.vwap) {
      lines.push(
        series.createPriceLine({
          price: snap.vwap,
          color: '#6b7d97',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'VWAP',
        })
      );
    }
    // Entry / SL / Target lines
    if (setup) {
      lines.push(
        series.createPriceLine({
          price: setup.entry,
          color: '#e7eef7',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `Entry ${setup.direction === 'long' ? 'L' : 'S'}`,
        })
      );
      lines.push(
        series.createPriceLine({
          price: setup.stoploss,
          color: '#ff5a6a',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'SL',
        })
      );
      lines.push(
        series.createPriceLine({
          price: setup.target1,
          color: '#00d4aa',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'T1',
        })
      );
      lines.push(
        series.createPriceLine({
          price: setup.target2,
          color: '#00d4aa',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'T2',
        })
      );
    }
    return () => {
      for (const l of lines) {
        try {
          series.removePriceLine(l);
        } catch {
          // ignore
        }
      }
    };
  }, [snap, setup]);

  return (
    <div className="chart-host">
      <div ref={hostRef} style={{ width: '100%', height: '100%' }} />
      {setup && (
        <div className="legend">
          <div className="row">
            <span className="swatch" style={{ background: '#e7eef7' }} /> Entry
          </div>
          <div className="row">
            <span className="swatch" style={{ background: '#ff5a6a' }} /> Stoploss / Resistance
          </div>
          <div className="row">
            <span className="swatch" style={{ background: '#00d4aa' }} /> Targets / Support
          </div>
          <div className="row">
            <span className="swatch" style={{ background: '#6b7d97' }} /> VWAP
          </div>
        </div>
      )}
    </div>
  );
}
