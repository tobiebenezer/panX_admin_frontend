'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { fmtMoney, fmtNum } from '@/lib/format';
import { Sparkline } from '@/components/charts';
import { useToast } from '@/components/Toast';
import { dispatchWorkerComputation } from '@/lib/analyticsWorker';

export interface InstrumentQuote {
  ticker: string;
  name: string;
  market: 'NGX' | 'US' | 'BONDS';
  currency: 'NGN' | 'USD';
  lastPrice: number;
  change24h: number;
  changePercent: number;
  bid: number;
  bidSize: number;
  ask: number;
  askSize: number;
  dayHigh: number;
  dayLow: number;
  yearHigh: number;
  yearLow: number;
  vwap: number;
  volume24h: number;
  marketCap: number;
  peRatio?: number;
  beta?: number;
  yieldBps?: number;
  venue: string;
  tradingStatus: 'ACTIVE' | 'HALTED' | 'CIRCUIT_TRIPPED';
  sparkline: number[];
}

export const SAMPLE_INSTRUMENTS: InstrumentQuote[] = [
  {
    ticker: 'MTNN',
    name: 'MTN Nigeria Communications Plc',
    market: 'NGX',
    currency: 'NGN',
    lastPrice: 245.0,
    change24h: 3.5,
    changePercent: 1.45,
    bid: 244.5,
    bidSize: 45000,
    ask: 245.0,
    askSize: 18200,
    dayHigh: 247.0,
    dayLow: 241.0,
    yearHigh: 285.0,
    yearLow: 190.0,
    vwap: 244.2,
    volume24h: 3420000,
    marketCap: 4980000000000,
    peRatio: 12.8,
    beta: 0.94,
    venue: 'NGX CSCS Central',
    tradingStatus: 'ACTIVE',
    sparkline: [241, 242.5, 241.8, 243.2, 244.0, 243.5, 245.0],
  },
  {
    ticker: 'AIRTELAFRI',
    name: 'Airtel Africa Plc',
    market: 'NGX',
    currency: 'NGN',
    lastPrice: 1950.0,
    change24h: -15.0,
    changePercent: -0.76,
    bid: 1948.0,
    bidSize: 5200,
    ask: 1952.0,
    askSize: 3100,
    dayHigh: 1975.0,
    dayLow: 1940.0,
    yearHigh: 2200.0,
    yearLow: 1450.0,
    vwap: 1955.4,
    volume24h: 420000,
    marketCap: 7330000000000,
    peRatio: 15.4,
    beta: 0.88,
    venue: 'NGX CSCS Central',
    tradingStatus: 'ACTIVE',
    sparkline: [1970, 1965, 1958, 1960, 1952, 1948, 1950],
  },
  {
    ticker: 'GTCO',
    name: 'Guaranty Trust Holding Co. Plc',
    market: 'NGX',
    currency: 'NGN',
    lastPrice: 48.5,
    change24h: 1.2,
    changePercent: 2.54,
    bid: 48.4,
    bidSize: 120000,
    ask: 48.5,
    askSize: 84000,
    dayHigh: 49.0,
    dayLow: 47.1,
    yearHigh: 54.0,
    yearLow: 32.5,
    vwap: 48.15,
    volume24h: 18450000,
    marketCap: 1428000000000,
    peRatio: 4.8,
    beta: 1.15,
    venue: 'NGX CSCS Central',
    tradingStatus: 'ACTIVE',
    sparkline: [47.1, 47.4, 47.8, 48.0, 48.2, 48.1, 48.5],
  },
  {
    ticker: 'DANGCEM',
    name: 'Dangote Cement Plc',
    market: 'NGX',
    currency: 'NGN',
    lastPrice: 650.0,
    change24h: 0.0,
    changePercent: 0.0,
    bid: 649.0,
    bidSize: 14000,
    ask: 650.0,
    askSize: 9500,
    dayHigh: 655.0,
    dayLow: 648.0,
    yearHigh: 760.0,
    yearLow: 520.0,
    vwap: 650.0,
    volume24h: 1120000,
    marketCap: 11075000000000,
    peRatio: 22.1,
    beta: 0.72,
    venue: 'Chapel Hill Denham Omnibus',
    tradingStatus: 'ACTIVE',
    sparkline: [650, 651, 650, 649, 652, 650, 650],
  },
  {
    ticker: 'AAPL',
    name: 'Apple Inc.',
    market: 'US',
    currency: 'USD',
    lastPrice: 232.45,
    change24h: 2.3,
    changePercent: 1.0,
    bid: 232.4,
    bidSize: 800,
    ask: 232.45,
    askSize: 1200,
    dayHigh: 233.8,
    dayLow: 230.1,
    yearHigh: 237.23,
    yearLow: 164.08,
    vwap: 232.1,
    volume24h: 48200000,
    marketCap: 3540000000000,
    peRatio: 33.8,
    beta: 1.08,
    venue: 'DriveWealth LLC / DTC',
    tradingStatus: 'ACTIVE',
    sparkline: [230.2, 231.0, 231.8, 231.5, 232.1, 232.0, 232.45],
  },
  {
    ticker: 'TSLA',
    name: 'Tesla Inc.',
    market: 'US',
    currency: 'USD',
    lastPrice: 228.1,
    change24h: -4.2,
    changePercent: -1.81,
    bid: 228.05,
    bidSize: 1400,
    ask: 228.15,
    askSize: 900,
    dayHigh: 234.5,
    dayLow: 226.4,
    yearHigh: 271.0,
    yearLow: 138.8,
    vwap: 229.4,
    volume24h: 64100000,
    marketCap: 728000000000,
    peRatio: 68.2,
    beta: 2.34,
    venue: 'DriveWealth LLC / DTC',
    tradingStatus: 'ACTIVE',
    sparkline: [234.0, 232.5, 231.0, 229.5, 227.8, 228.5, 228.1],
  },
  {
    ticker: 'NVDA',
    name: 'NVIDIA Corporation',
    market: 'US',
    currency: 'USD',
    lastPrice: 134.8,
    change24h: 6.4,
    changePercent: 4.98,
    bid: 134.75,
    bidSize: 2400,
    ask: 134.82,
    askSize: 1800,
    dayHigh: 136.0,
    dayLow: 129.2,
    yearHigh: 140.76,
    yearLow: 39.23,
    vwap: 133.6,
    volume24h: 112000000,
    marketCap: 3310000000000,
    peRatio: 52.4,
    beta: 1.68,
    venue: 'DriveWealth LLC / DTC',
    tradingStatus: 'ACTIVE',
    sparkline: [129.5, 131.0, 132.8, 133.5, 133.0, 134.2, 134.8],
  },
  {
    ticker: 'FGN-2029',
    name: 'Federal Republic of Nigeria 14.55% Apr 2029',
    market: 'BONDS',
    currency: 'NGN',
    lastPrice: 98.4,
    change24h: 0.15,
    changePercent: 0.15,
    bid: 98.35,
    bidSize: 50000000,
    ask: 98.45,
    askSize: 30000000,
    dayHigh: 98.6,
    dayLow: 98.2,
    yearHigh: 104.2,
    yearLow: 92.0,
    vwap: 98.38,
    volume24h: 185000000,
    marketCap: 750000000000,
    yieldBps: 1540,
    venue: 'FMDQ Securities Exchange',
    tradingStatus: 'ACTIVE',
    sparkline: [98.2, 98.25, 98.3, 98.32, 98.38, 98.35, 98.4],
  },
];

type ChartInterval = '1D' | '1W' | '1M' | '1Y';
type MarketFilter = 'ALL' | 'NGX' | 'US' | 'BONDS';

const MACRO_INDICES = [
  { label: 'NGX ASI', value: '98,410.22', change: '+1.42%', up: true },
  { label: 'S&P 500', value: '5,815.03', change: '+0.35%', up: true },
  { label: 'GSE Composite', value: '3,780.12', change: '-0.12%', up: false },
  { label: 'US 10Y', value: '4.28%', change: '+2 bps', up: true },
  { label: 'Brent Crude', value: '$78.40', change: '+0.80%', up: true },
];

const MARKET_OPTIONS: Array<{ value: MarketFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'NGX', label: 'NGX' },
  { value: 'US', label: 'US' },
  { value: 'BONDS', label: 'Bonds' },
];

const MARKET_LABELS: Record<InstrumentQuote['market'], string> = {
  NGX: 'NGX',
  US: 'US',
  BONDS: 'Bonds',
};

function fmtCompactMoney(value: number, currency: 'NGN' | 'USD'): string {
  const prefix = currency === 'USD' ? '$' : 'NGN ';
  if (value >= 1e12) return `${prefix}${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `${prefix}${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${prefix}${(value / 1e6).toFixed(1)}M`;
  return fmtMoney(value, currency);
}

function fmtAxisPrice(value: number, currency: 'NGN' | 'USD'): string {
  const prefix = currency === 'USD' ? '$' : '₦';
  if (value >= 1000) return `${prefix}${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  return `${prefix}${value.toFixed(2)}`;
}

function rangePercent(value: number, low: number, high: number): number {
  if (high <= low) return 50;
  return Math.max(4, Math.min(96, ((value - low) / (high - low)) * 100));
}

function buildChartSeries(inst: InstrumentQuote, interval: ChartInterval): Array<{ label: string; price: number }> {
  const seed = inst.ticker.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const wave = (i: number, amp: number) => Math.sin((i + seed) * 0.9) * amp + Math.cos((i * 1.4 + seed) * 0.6) * amp * 0.4;

  if (interval === '1D') {
    const labels = [
      '09:30', '10:00', '10:30', '11:00', '11:30', '12:00',
      '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
    ];
    const src = inst.sparkline.length >= 2 ? inst.sparkline : [inst.dayLow, inst.lastPrice];
    return labels.map((label, idx) => {
      if (idx === labels.length - 1) return { label, price: inst.lastPrice };
      const pos = (idx / (labels.length - 1)) * (src.length - 1);
      const lo = Math.floor(pos);
      const hi = Math.min(src.length - 1, lo + 1);
      const frac = pos - lo;
      const base = src[lo] + (src[hi] - src[lo]) * frac;
      const clamped = Math.max(inst.dayLow, Math.min(inst.dayHigh, base));
      return { label, price: Number(clamped.toFixed(2)) };
    });
  }

  if (interval === '1W') {
    const labels = ['Mon', 'Mon PM', 'Tue', 'Tue PM', 'Wed', 'Wed PM', 'Thu', 'Thu PM', 'Fri', 'Close'];
    const span = Math.max(inst.lastPrice * 0.028, inst.dayHigh - inst.dayLow);
    const start = inst.changePercent >= 0 ? inst.lastPrice - span * 0.48 : inst.lastPrice + span * 0.48;
    return labels.map((label, idx) => {
      if (idx === labels.length - 1) return { label, price: inst.lastPrice };
      const t = idx / (labels.length - 1);
      const price = start + (inst.lastPrice - start) * t + wave(idx, span * 0.16);
      return { label, price: Number(Math.max(inst.yearLow, price).toFixed(2)) };
    });
  }

  if (interval === '1M') {
    const labels = ['Wk 1', 'D4', 'D7', 'Wk 2', 'D11', 'D14', 'Wk 3', 'D18', 'D21', 'Wk 4', 'D27', 'Today'];
    const span = Math.max(inst.lastPrice * 0.075, (inst.yearHigh - inst.yearLow) * 0.25);
    const start = inst.changePercent >= 0 ? inst.lastPrice - span * 0.45 : inst.lastPrice + span * 0.45;
    return labels.map((label, idx) => {
      if (idx === labels.length - 1) return { label, price: inst.lastPrice };
      const t = idx / (labels.length - 1);
      const price = start + (inst.lastPrice - start) * t + wave(idx + 3, span * 0.18);
      return { label, price: Number(Math.max(inst.yearLow, Math.min(inst.yearHigh, price)).toFixed(2)) };
    });
  }

  const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const span = Math.max(inst.lastPrice * 0.1, inst.yearHigh - inst.yearLow);
  const start = inst.yearLow + span * (inst.changePercent >= 0 ? 0.18 : 0.72);
  return labels.map((label, idx) => {
    if (idx === labels.length - 1) return { label, price: inst.lastPrice };
    const t = idx / (labels.length - 1);
    const price = start + (inst.lastPrice - start) * t + wave(idx + 7, span * 0.14);
    return { label, price: Number(Math.max(inst.yearLow, Math.min(inst.yearHigh, price)).toFixed(2)) };
  });
}

export function TraderTerminal() {
  const { toast } = useToast();
  const [instruments, setInstruments] = useState<InstrumentQuote[]>(SAMPLE_INSTRUMENTS);
  const [selectedTicker, setSelectedTicker] = useState<string>('MTNN');
  const [marketFilter, setMarketFilter] = useState<MarketFilter>('ALL');
  const [search, setSearch] = useState('');
  const [chartInterval, setChartInterval] = useState<ChartInterval>('1D');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [internalHaltModal, setInternalHaltModal] = useState<InstrumentQuote | null>(null);
  const [reason, setReason] = useState('');
  const [workerMetric, setWorkerMetric] = useState<{ vwap: number; volatility: number } | null>(null);

  const activeInstrument = instruments.find((i) => i.ticker === selectedTicker) || instruments[0];

  useEffect(() => {
    setHoverIndex(null);
    const syntheticTrades = [
      { price: activeInstrument.dayLow, volume: 150000, timestamp: Date.now() - 3600000 * 4 },
      { price: activeInstrument.lastPrice * 0.995, volume: 450000, timestamp: Date.now() - 3600000 * 3 },
      { price: activeInstrument.lastPrice, volume: 820000, timestamp: Date.now() - 3600000 * 2 },
      { price: activeInstrument.dayHigh, volume: 600000, timestamp: Date.now() - 3600000 },
      { price: activeInstrument.lastPrice, volume: 350000, timestamp: Date.now() },
    ];

    dispatchWorkerComputation({
      type: 'CALCULATE_VWAP_VOLATILITY',
      payload: { trades: syntheticTrades },
    }).then((res) => {
      setWorkerMetric({
        vwap: res.data.vwap,
        volatility: res.data.volatility,
      });
    });
  }, [activeInstrument.ticker, activeInstrument.lastPrice, activeInstrument.dayLow, activeInstrument.dayHigh]);

  useEffect(() => {
    setHoverIndex(null);
  }, [chartInterval]);

  useEffect(() => {
    if (!internalHaltModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInternalHaltModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [internalHaltModal]);

  const filteredInstruments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return instruments.filter((i) => {
      if (marketFilter !== 'ALL' && i.market !== marketFilter) return false;
      if (q) {
        return i.ticker.toLowerCase().includes(q) || i.name.toLowerCase().includes(q);
      }
      return true;
    });
  }, [instruments, marketFilter, search]);

  const series = useMemo(() => buildChartSeries(activeInstrument, chartInterval), [activeInstrument, chartInterval]);

  const periodFirst = series[0]?.price ?? activeInstrument.lastPrice;
  const periodLast = series[series.length - 1]?.price ?? activeInstrument.lastPrice;
  const periodPositive = periodLast >= periodFirst;
  const strokeColor = periodPositive ? 'var(--gain)' : 'var(--loss)';
  const gradId = `terminal-area-${activeInstrument.ticker.replace(/[^a-zA-Z0-9]/g, '')}-${chartInterval}`;

  const readoutIndex = hoverIndex !== null ? hoverIndex : series.length - 1;
  const readoutPoint = series[readoutIndex] ?? series[series.length - 1];
  const readoutDelta = readoutPoint.price - periodFirst;
  const readoutPct = periodFirst > 0 ? (readoutDelta / periodFirst) * 100 : 0;

  // SVG chart geometry
  const W = 720;
  const H = 220;
  const padL = 8;
  const padR = 64;
  const padT = 16;
  const padB = 14;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const prices = series.map((p) => p.price);
  const rawMin = Math.min(...prices);
  const rawMax = Math.max(...prices);
  const padding = Math.max((rawMax - rawMin) * 0.16, rawMax * 0.004, 0.05);
  const minVal = rawMin - padding;
  const maxVal = rawMax + padding;
  const valSpan = maxVal - minVal || 1;

  const coords = series.map((pt, i) => ({
    x: padL + (i / Math.max(1, series.length - 1)) * plotW,
    y: padT + (1 - (pt.price - minVal) / valSpan) * plotH,
    ...pt,
  }));

  const linePath = coords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(H - padB).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(H - padB).toFixed(1)} Z`;
  const activeCoord = coords[readoutIndex] ?? coords[coords.length - 1];
  const gridLevels = [0, 0.33, 0.67, 1].map((f) => ({
    y: padT + f * plotH,
    value: maxVal - f * valSpan,
  }));
  const xTickIndices = [0, Math.floor((series.length - 1) / 3), Math.floor(((series.length - 1) * 2) / 3), series.length - 1];

  const spreadBps = ((activeInstrument.ask - activeInstrument.bid) / activeInstrument.lastPrice) * 10000;

  // Simulated 5-level Order Book Depth
  const orderBookBids = [
    { price: activeInstrument.bid, size: activeInstrument.bidSize, total: activeInstrument.bidSize },
    { price: Number((activeInstrument.bid * 0.998).toFixed(2)), size: Math.round(activeInstrument.bidSize * 0.85), total: Math.round(activeInstrument.bidSize * 1.85) },
    { price: Number((activeInstrument.bid * 0.995).toFixed(2)), size: Math.round(activeInstrument.bidSize * 1.4), total: Math.round(activeInstrument.bidSize * 3.25) },
    { price: Number((activeInstrument.bid * 0.992).toFixed(2)), size: Math.round(activeInstrument.bidSize * 0.7), total: Math.round(activeInstrument.bidSize * 3.95) },
    { price: Number((activeInstrument.bid * 0.988).toFixed(2)), size: Math.round(activeInstrument.bidSize * 2.1), total: Math.round(activeInstrument.bidSize * 6.05) },
  ];
  const orderBookAsks = [
    { price: activeInstrument.ask, size: activeInstrument.askSize, total: activeInstrument.askSize },
    { price: Number((activeInstrument.ask * 1.002).toFixed(2)), size: Math.round(activeInstrument.askSize * 0.9), total: Math.round(activeInstrument.askSize * 1.9) },
    { price: Number((activeInstrument.ask * 1.005).toFixed(2)), size: Math.round(activeInstrument.askSize * 1.6), total: Math.round(activeInstrument.askSize * 3.5) },
    { price: Number((activeInstrument.ask * 1.008).toFixed(2)), size: Math.round(activeInstrument.askSize * 0.8), total: Math.round(activeInstrument.askSize * 4.3) },
    { price: Number((activeInstrument.ask * 1.012).toFixed(2)), size: Math.round(activeInstrument.askSize * 2.4), total: Math.round(activeInstrument.askSize * 6.7) },
  ];
  const maxDepth = Math.max(orderBookBids[4].total, orderBookAsks[4].total);

  function handleChartPointer(e: React.MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(padL, Math.min(W - padR, relX));
    const idx = Math.round(((clamped - padL) / plotW) * (series.length - 1));
    setHoverIndex(Math.max(0, Math.min(series.length - 1, idx)));
  }

  function handleHaltClick(instrument: InstrumentQuote) {
    setReason('');
    setInternalHaltModal(instrument);
  }

  return (
    <div className="terminal-root">
      {/* Macro indices strip */}
      <div className="terminal-tape" aria-label="Market indices">
        <div className="terminal-tape-items">
          {MACRO_INDICES.map((idx) => (
            <div key={idx.label} className="terminal-tape-item">
              <span className="terminal-tape-label">{idx.label}</span>
              <span className="terminal-tape-value">{idx.value}</span>
              <span className={idx.up ? 'terminal-tape-up' : 'terminal-tape-down'}>{idx.change}</span>
            </div>
          ))}
        </div>
        <div className="terminal-tape-status">
          <i className="ti ti-circle-check" aria-hidden="true" />
          <span>STP venues connected</span>
        </div>
      </div>

      {/* Main workspace split */}
      <div className="terminal-grid">
        {/* Watchlist */}
        <section className="terminal-watchlist" aria-label="Instruments watchlist">
          <div className="terminal-watch-head">
            <div className="terminal-watch-title">
              <h2>Instruments</h2>
              <span className="terminal-watch-count">{filteredInstruments.length}</span>
            </div>

            <div className="terminal-search">
              <i className="ti ti-search" aria-hidden="true" />
              <input
                type="text"
                aria-label="Filter instruments by symbol or company"
                placeholder="Filter by symbol or company..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  className="terminal-search-clear"
                  onClick={() => setSearch('')}
                >
                  <i className="ti ti-x" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="work-filter terminal-market-filter" role="group" aria-label="Filter by market">
              {MARKET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={marketFilter === opt.value}
                  onClick={() => setMarketFilter(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div
            className="terminal-list"
            role="listbox"
            aria-label="Listed instruments"
            onKeyDown={(e) => {
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
              e.preventDefault();
              const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="option"]'));
              const cur = buttons.indexOf(document.activeElement as HTMLButtonElement);
              if (buttons.length === 0) return;
              const next = (cur + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
              buttons[next].focus();
            }}
          >
            {filteredInstruments.length === 0 ? (
              <div className="terminal-empty">
                <p>No instruments match your filter.</p>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary"
                  onClick={() => {
                    setSearch('');
                    setMarketFilter('ALL');
                  }}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              filteredInstruments.map((inst) => {
                const isSelected = inst.ticker === activeInstrument.ticker;
                const isPositive = inst.changePercent >= 0;
                return (
                  <button
                    key={inst.ticker}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`terminal-row ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedTicker(inst.ticker)}
                  >
                    <div className="terminal-row-main">
                      <div className="terminal-row-top">
                        <span className="terminal-ticker">{inst.ticker}</span>
                        <span className="terminal-market">{MARKET_LABELS[inst.market]}</span>
                        {inst.tradingStatus !== 'ACTIVE' && (
                          <span className="terminal-status-pill is-halted">Halted</span>
                        )}
                      </div>
                      <div className="terminal-name">{inst.name}</div>
                    </div>

                    <div className="terminal-row-quote">
                      <span className="terminal-row-price">{fmtMoney(inst.lastPrice, inst.currency)}</span>
                      <span className={`terminal-row-delta ${isPositive ? 'is-gain' : 'is-loss'}`}>
                        {isPositive ? '+' : ''}{inst.changePercent.toFixed(2)}%
                      </span>
                    </div>

                    <div className="terminal-row-spark" aria-hidden="true">
                      <Sparkline
                        data={inst.sparkline}
                        color={isPositive ? '#007453' : '#c93048'}
                        height={28}
                        width={56}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Instrument detail workspace */}
        <section className="terminal-detail" aria-label={`${activeInstrument.ticker} details`}>
          <header className="terminal-head">
            <div>
              <div className="terminal-head-title">
                <h2>{activeInstrument.ticker}</h2>
                <span className={`terminal-status-pill ${activeInstrument.tradingStatus === 'ACTIVE' ? 'is-active' : 'is-halted'}`}>
                  {activeInstrument.tradingStatus === 'ACTIVE' ? 'Active' : 'Halted'}
                </span>
              </div>
              <p className="terminal-head-sub">
                {activeInstrument.name} · {activeInstrument.venue}
              </p>
            </div>
            <button
              type="button"
              className={`btn ${activeInstrument.tradingStatus === 'ACTIVE' ? 'btn-outline-danger' : 'btn-primary'}`}
              onClick={() => handleHaltClick(activeInstrument)}
            >
              <i className={`ti ${activeInstrument.tradingStatus === 'ACTIVE' ? 'ti-player-pause' : 'ti-player-play'} me-1`} aria-hidden="true" />
              {activeInstrument.tradingStatus === 'ACTIVE' ? 'Halt trading' : 'Resume trading'}
            </button>
          </header>

          {/* Unified metric strip */}
          <dl className="terminal-kpis">
            <div>
              <dt>Last price</dt>
              <dd>
                <strong>{fmtMoney(activeInstrument.lastPrice, activeInstrument.currency)}</strong>
                <span className={activeInstrument.changePercent >= 0 ? 'is-gain' : 'is-loss'}>
                  {activeInstrument.changePercent >= 0 ? '+' : ''}
                  {activeInstrument.change24h.toFixed(2)} ({activeInstrument.changePercent >= 0 ? '+' : ''}
                  {activeInstrument.changePercent.toFixed(2)}%)
                </span>
              </dd>
            </div>

            <div>
              <dt>Bid / Ask</dt>
              <dd>
                <strong className="terminal-kpi-pair">
                  {fmtMoney(activeInstrument.bid, activeInstrument.currency)} / {fmtMoney(activeInstrument.ask, activeInstrument.currency)}
                </strong>
                <span>{spreadBps.toFixed(1)} bps spread</span>
              </dd>
            </div>

            <div>
              <dt>Day range</dt>
              <dd>
                <strong className="terminal-kpi-pair">
                  {fmtMoney(activeInstrument.dayLow, activeInstrument.currency)} – {fmtMoney(activeInstrument.dayHigh, activeInstrument.currency)}
                </strong>
                <div className="terminal-range-track" aria-hidden="true">
                  <i style={{ left: `${rangePercent(activeInstrument.lastPrice, activeInstrument.dayLow, activeInstrument.dayHigh)}%` }} />
                </div>
                <span>
                  VWAP {fmtMoney(workerMetric ? workerMetric.vwap : activeInstrument.vwap, activeInstrument.currency)}
                  {workerMetric ? ` · ${workerMetric.volatility}% vol` : ''}
                </span>
              </dd>
            </div>

            <div>
              <dt>Volume &amp; market cap</dt>
              <dd>
                <strong className="terminal-kpi-pair">{fmtNum(activeInstrument.volume24h)} units</strong>
                <span>Cap: {fmtCompactMoney(activeInstrument.marketCap, activeInstrument.currency)}</span>
              </dd>
            </div>
          </dl>

          {/* Interactive SVG price chart */}
          <div className="terminal-chart-block">
            <div className="terminal-chart-head">
              <div>
                <h3>Price feed</h3>
                <div className="terminal-chart-readout">
                  <span className="terminal-readout-price">
                    {fmtMoney(readoutPoint.price, activeInstrument.currency)}
                  </span>
                  <span className={readoutDelta >= 0 ? 'is-gain' : 'is-loss'}>
                    {readoutDelta >= 0 ? '+' : ''}
                    {readoutDelta.toFixed(2)} ({readoutPct >= 0 ? '+' : ''}
                    {readoutPct.toFixed(2)}%)
                  </span>
                  <span className="terminal-readout-time">{readoutPoint.label}</span>
                </div>
              </div>

              <div className="work-filter" role="group" aria-label="Chart timeframe">
                {(['1D', '1W', '1M', '1Y'] as const).map((iv) => (
                  <button
                    key={iv}
                    type="button"
                    aria-pressed={chartInterval === iv}
                    onClick={() => setChartInterval(iv)}
                  >
                    {iv}
                  </button>
                ))}
              </div>
            </div>

            <div className="terminal-chart-surface">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="terminal-svg"
                role="img"
                aria-label={`${activeInstrument.ticker} ${chartInterval} price chart`}
                onMouseMove={handleChartPointer}
                onMouseLeave={() => setHoverIndex(null)}
              >
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={strokeColor} stopOpacity="0.2" />
                    <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {gridLevels.map((lvl, idx) => (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={lvl.y}
                      x2={W - padR}
                      y2={lvl.y}
                      stroke="var(--line)"
                      strokeWidth="1"
                    />
                    <text
                      x={W - padR + 8}
                      y={lvl.y + 4}
                      fill="var(--quiet)"
                      fontSize="12"
                      fontFamily="var(--bs-body-font-family)"
                    >
                      {fmtAxisPrice(lvl.value, activeInstrument.currency)}
                    </text>
                  </g>
                ))}

                <path d={areaPath} fill={`url(#${gradId})`} />
                <path
                  d={linePath}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />

                {hoverIndex !== null && (
                  <line
                    x1={activeCoord.x}
                    y1={padT}
                    x2={activeCoord.x}
                    y2={H - padB}
                    stroke="var(--quiet)"
                    strokeWidth="1"
                    strokeDasharray="4 4"
                  />
                )}

                <circle cx={activeCoord.x} cy={activeCoord.y} r="9" fill={strokeColor} fillOpacity="0.2" />
                <circle cx={activeCoord.x} cy={activeCoord.y} r="4.5" fill={strokeColor} />
              </svg>

              <div className="terminal-chart-axis">
                {xTickIndices.map((idx) => (
                  <span key={`${chartInterval}-${idx}`}>{series[idx]?.label}</span>
                ))}
              </div>
            </div>
          </div>

          {/* Lower split: order book & instrument details */}
          <div className="terminal-lower">
            <div className="terminal-book">
              <div className="terminal-subhead">
                <h3>Order book depth</h3>
                <span>Spread {spreadBps.toFixed(1)} bps</span>
              </div>

              <div className="terminal-book-cols">
                <div>
                  <div className="terminal-book-labels">
                    <span>Bid qty</span>
                    <span>Bid</span>
                  </div>
                  {orderBookBids.map((b, i) => (
                    <div key={i} className="terminal-book-row is-bid">
                      <span className="terminal-book-qty">{fmtNum(b.size)}</span>
                      <span className="terminal-book-price is-gain">{fmtMoney(b.price, activeInstrument.currency)}</span>
                      <i
                        aria-hidden="true"
                        style={{ width: `${(b.total / maxDepth) * 100}%` }}
                      />
                    </div>
                  ))}
                </div>

                <div>
                  <div className="terminal-book-labels">
                    <span>Ask</span>
                    <span>Ask qty</span>
                  </div>
                  {orderBookAsks.map((a, i) => (
                    <div key={i} className="terminal-book-row is-ask">
                      <span className="terminal-book-price is-loss">{fmtMoney(a.price, activeInstrument.currency)}</span>
                      <span className="terminal-book-qty">{fmtNum(a.size)}</span>
                      <i
                        aria-hidden="true"
                        style={{ width: `${(a.total / maxDepth) * 100}%` }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="terminal-info">
              <div className="terminal-subhead">
                <h3>Instrument details</h3>
              </div>
              <dl className="terminal-stats">
                {activeInstrument.yieldBps !== undefined ? (
                  <div>
                    <dt>Yield (YTM)</dt>
                    <dd>{(activeInstrument.yieldBps / 100).toFixed(2)}%</dd>
                  </div>
                ) : (
                  <div>
                    <dt>P/E ratio (TTM)</dt>
                    <dd>{activeInstrument.peRatio ?? '—'}</dd>
                  </div>
                )}
                <div>
                  <dt>Beta (5Y)</dt>
                  <dd>{activeInstrument.beta ?? '—'}</dd>
                </div>
                <div>
                  <dt>52-week range</dt>
                  <dd className="terminal-stat-range">
                    <span>
                      {fmtMoney(activeInstrument.yearLow, activeInstrument.currency)} – {fmtMoney(activeInstrument.yearHigh, activeInstrument.currency)}
                    </span>
                    <div className="terminal-range-track" aria-hidden="true">
                      <i style={{ left: `${rangePercent(activeInstrument.lastPrice, activeInstrument.yearLow, activeInstrument.yearHigh)}%` }} />
                    </div>
                  </dd>
                </div>
                <div>
                  <dt>Custody venue</dt>
                  <dd>{activeInstrument.venue}</dd>
                </div>
                <div>
                  <dt>Suitability</dt>
                  <dd className="is-gain">
                    <i className="ti ti-shield-check me-1" aria-hidden="true" />
                    Verified retail &amp; corporate
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      </div>

      {/* Trading halt / resume simulation dialog */}
      {internalHaltModal && (
        <div
          className="terminal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="terminal-halt-title"
          onClick={() => setInternalHaltModal(null)}
        >
          <div className="terminal-modal" onClick={(e) => e.stopPropagation()}>
            <header className="terminal-modal-head">
              <div>
                <h3 id="terminal-halt-title">
                  {internalHaltModal.tradingStatus === 'ACTIVE' ? 'Pause trading' : 'Resume trading'}
                </h3>
                <p>
                  {internalHaltModal.ticker} · {internalHaltModal.name}
                </p>
              </div>
              <button
                type="button"
                className="terminal-modal-close"
                aria-label="Close dialog"
                onClick={() => setInternalHaltModal(null)}
              >
                <i className="ti ti-x" aria-hidden="true" />
              </button>
            </header>

            <div className="terminal-modal-body">
              <dl className="terminal-modal-meta">
                <div>
                  <dt>Venue</dt>
                  <dd>{internalHaltModal.venue}</dd>
                </div>
                <div>
                  <dt>Last price</dt>
                  <dd>{fmtMoney(internalHaltModal.lastPrice, internalHaltModal.currency)}</dd>
                </div>
                <div>
                  <dt>Current status</dt>
                  <dd>{internalHaltModal.tradingStatus === 'ACTIVE' ? 'Active' : 'Halted'}</dd>
                </div>
              </dl>

              <label className="terminal-modal-label" htmlFor="terminal-halt-reason">
                Reason or SEC reference
              </label>
              <textarea
                id="terminal-halt-reason"
                className="form-control"
                rows={3}
                placeholder="Enter regulatory notice or internal risk rationale..."
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>

            <footer className="terminal-modal-foot">
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => setInternalHaltModal(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`btn ${internalHaltModal.tradingStatus === 'ACTIVE' ? 'btn-danger' : 'btn-primary'}`}
                disabled={!reason.trim()}
                onClick={() => {
                  const nextStatus = internalHaltModal.tradingStatus === 'ACTIVE' ? 'HALTED' : 'ACTIVE';
                  setInstruments((prev) =>
                    prev.map((i) => (i.ticker === internalHaltModal.ticker ? { ...i, tradingStatus: nextStatus } : i))
                  );
                  toast('success', `Simulation: ${internalHaltModal.ticker} set to ${nextStatus === 'ACTIVE' ? 'Active' : 'Halted'}`);
                  setInternalHaltModal(null);
                }}
              >
                {internalHaltModal.tradingStatus === 'ACTIVE' ? 'Simulate halt' : 'Simulate reopening'}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
