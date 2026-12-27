'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { Modal } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, appendDateParams } from '@/lib/dateFilter';

interface DefinitionModalState {
  title: string;
  definition: string;
  source: string;
}

const TARGETS = [
  { label: 'Settled volume', value: '$14.82M / $20M', pct: 74 },
  { label: 'Active customers', value: '18,490 / 20,000', pct: 92 },
  { label: 'Investment custody AUM', value: '$1.82M / $2.5M', pct: 73 },
];

const REVENUE_STREAMS = [
  {
    name: 'Corridor FX spread',
    detail: 'NGN to USD, NGN to GBP, KES to NGN',
    gross: '$218,400',
    cost: '$34,100',
    margin: '$184,300',
    pct: '84.4%',
  },
  {
    name: 'Investment commissions',
    detail: 'US equities (DriveWealth) and NGX shares',
    gross: '$74,200',
    cost: '$16,500',
    margin: '$57,700',
    pct: '77.8%',
  },
  {
    name: 'Treasury cash interest',
    detail: 'Overnight yield on settlement float',
    gross: '$32,150',
    cost: '$0',
    margin: '$32,150',
    pct: '100%',
  },
  {
    name: 'Dividend FX processing',
    detail: 'Corporate action distribution withholding',
    gross: '$11,800',
    cost: '$2,100',
    margin: '$9,700',
    pct: '82.2%',
  },
  {
    name: 'Fiat payout and withdrawal fees',
    detail: 'Bank NIP rails and mobile money',
    gross: '$18,400',
    cost: '$9,200',
    margin: '$9,200',
    pct: '50.0%',
  },
];

const CUSTODIANS = [
  {
    name: 'Access Bank Plc',
    detail: 'Segregated NGN settlement trust',
    currency: 'NGN',
    balance: '₦4,210,500,000',
    runway: '18.4 days',
    warn: false,
  },
  {
    name: 'DriveWealth LLC',
    detail: 'US brokerage omnibus cash',
    currency: 'USD',
    balance: '$1,820,400',
    runway: '14.1 days',
    warn: false,
  },
  {
    name: 'Flutterwave prefund float',
    detail: 'NIP outbound payout rail',
    currency: 'NGN',
    balance: '₦840,000,000',
    runway: '6.8 days',
    warn: true,
  },
  {
    name: 'YellowCard crypto custody',
    detail: 'USDT and USDC settlement',
    currency: 'USDT',
    balance: '1,240,000',
    runway: '22.0 days',
    warn: false,
  },
];

const FUNNEL_STAGES = [
  { label: 'Registered', count: '24,910', share: '100%', pct: 100 },
  { label: 'Verified', count: '18,490', share: '74.2%', pct: 74.2 },
  { label: 'Funded wallet', count: '15,120', share: '60.7%', pct: 60.7 },
  { label: 'Traded stocks', count: '6,840', share: '27.5%', pct: 27.5 },
];

const RISK_ITEMS = [
  { label: 'Open AML alerts', value: '4 pending review', tone: 'warn' as const },
  { label: 'Upcoming regulatory filings', value: '2 due (CBN and SEC)', tone: 'neutral' as const },
  { label: 'Connected providers', value: '6 of 6 operational', tone: 'ok' as const },
  { label: 'Platform limit exceptions', value: '0 active overrides', tone: 'neutral' as const },
];

export default function ExecutiveStakeholderPage() {
  const [definition, setDefinition] = useState<DefinitionModalState | null>(null);
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);
  const [controlData, setControlData] = useState<Record<string, any> | null>(null);
  const [opsMetrics, setOpsMetrics] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [boardCommentary, setBoardCommentary] = useState(
    'Strong month-on-month growth across NGN to USD and NGN to GBP corridors (+24.2%). Nigerian cross-border retail volume remains resilient. US stock brokerage integration with DriveWealth reached $1.8M in aggregate retail custody holdings. Prefunding buffer at Flutterwave maintained above 14 days runway.'
  );
  const [notice, setNotice] = useState('');
  const { user } = useUser();
  const draftKey = `kobotap:board:2026-Q3:${user?.id ?? 'local'}`;
  const isMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';

  const loadExecutiveData = useCallback((range: DateRange) => {
    setLoading(true);
    setFetchError(null);
    const params = new URLSearchParams();
    appendDateParams(params, range);
    const qs = params.toString();
    let firstErr: string | null = null;
    const capture = (err: any) => {
      if (!firstErr) firstErr = err?.payload?.error || err?.message || 'Could not load live executive metrics';
      return null;
    };
    Promise.all([
      api.get('/admin/control-dashboard').catch(capture),
      api.get(`/admin/business-operations/metrics${qs ? `?${qs}` : ''}`).catch(capture),
    ])
      .then(([dash, metrics]) => {
        if (dash) setControlData(dash);
        if (metrics) setOpsMetrics(metrics);
        if (!dash && !metrics && firstErr) setFetchError(firstErr);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadExecutiveData(dateRange);
  }, [dateRange, loadExecutiveData]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved !== null) setBoardCommentary(saved);
    } catch {
      setNotice('Browser storage is unavailable.');
    }
  }, [draftKey]);

  const openDefinition = (title: string, text: string, source: string) => {
    setDefinition({ title, definition: text, source });
  };

  const handleSaveDraft = () => {
    try {
      localStorage.setItem(draftKey, boardCommentary);
      setNotice('Draft saved in this browser.');
    } catch {
      setNotice('Could not save the draft in this browser.');
    }
  };

  const liveRiskItems = controlData
    ? [
        {
          label: 'Open AML alerts',
          value: `${Number(controlData.open_aml_alerts ?? 0)} open`,
          tone: (Number(controlData.open_aml_alerts ?? 0) > 0 ? 'warn' : 'ok') as 'warn' | 'ok' | 'neutral',
        },
        {
          label: 'Pending KYC reviews',
          value: `${Number(controlData.pending_kyc_reviews ?? 0)} pending`,
          tone: (Number(controlData.pending_kyc_reviews ?? 0) > 0 ? 'warn' : 'ok') as 'warn' | 'ok' | 'neutral',
        },
        {
          label: 'Providers down',
          value: `${Number(controlData.providers_down ?? 0)} down`,
          tone: (Number(controlData.providers_down ?? 0) > 0 ? 'warn' : 'ok') as 'warn' | 'ok' | 'neutral',
        },
        {
          label: 'Active kill switches',
          value: `${Number(controlData.active_kill_switches ?? 0)} active`,
          tone: (Number(controlData.active_kill_switches ?? 0) > 0 ? 'warn' : 'neutral') as 'warn' | 'ok' | 'neutral',
        },
      ]
    : RISK_ITEMS;

  const hasLiveVolume = opsMetrics && opsMetrics.transaction_volume !== undefined && opsMetrics.transaction_volume !== null;
  const settledVolumeDisplay = hasLiveVolume
    ? `${opsMetrics.currency || 'USD'} ${Number(opsMetrics.transaction_volume).toLocaleString()}`
    : '$14,820,400';
  const netRevenueDisplay = hasLiveVolume && opsMetrics.gross_margin !== undefined
    ? `${opsMetrics.currency || 'USD'} ${Number(opsMetrics.gross_margin).toLocaleString()}`
    : '$342,850';

  return (
    <div className="exec-desk board-report">
      <header className="exec-head">
        <div className="exec-head-meta">
          <h1>Executive report</h1>
          <p className="exec-period">
            {controlData || hasLiveVolume
              ? 'Live summary metrics (detailed breakdowns below are Q3 2026 baseline samples)'
              : isMock
              ? 'Q3 2026 sample report'
              : 'Q3 2026 baseline report'}
          </p>
        </div>
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <DateRangeFilter
            value={dateRange}
            ariaLabel="Filter executive metrics by date"
            onChange={setDateRange}
          />
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            disabled={loading}
            onClick={() => loadExecutiveData(dateRange)}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => window.print()}>
            Print or save PDF
          </button>
        </div>
      </header>
      {fetchError && !isMock && (
        <div className="customers-error" role="alert">
          <span>{fetchError}</span>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => loadExecutiveData(dateRange)}>
            Retry
          </button>
        </div>
      )}

      <section className="exec-scorecard" aria-label="Quarterly summary metrics">
        <div className="exec-lead">
          <div className="exec-metric-head">
            <span className="exec-metric-label">Settled volume</span>
            <button
              type="button"
              className="exec-def-btn"
              aria-label="Settled volume definition"
              onClick={() =>
                openDefinition(
                  'Settled volume',
                  'The cumulative face value of all fiat and crypto transfers, stock orders, and bill payments successfully executed through the exchange core within the selected timeframe. Excludes canceled, reversed, or refunded legs.',
                  'Core ledger settlement engine'
                )
              }
            >
              <i className="ti ti-help-circle" aria-hidden="true" />
            </button>
          </div>
          <p className="exec-lead-value">{settledVolumeDisplay}</p>
          <p className="exec-metric-note">
            {hasLiveVolume
              ? `${Number(opsMetrics.transaction_count ?? 0).toLocaleString()} settled transactions`
              : '+18.4% vs previous period'}
          </p>
        </div>

        <div className="exec-sub-grid">
          <div className="exec-sub-cell">
            <div className="exec-metric-head">
              <span className="exec-metric-label">Net revenue</span>
              <button
                type="button"
                className="exec-def-btn"
                aria-label="Net revenue definition"
                onClick={() =>
                  openDefinition(
                    'Net revenue',
                    'Actual cash revenue captured from FX spreads, retail brokerage trading commissions, fiat withdrawal fees, and dividend processing fees, net of provider interchange expenses.',
                    'Treasury general ledger'
                  )
                }
              >
                <i className="ti ti-help-circle" aria-hidden="true" />
              </button>
            </div>
            <p className="exec-sub-value">{netRevenueDisplay}</p>
            <p className="exec-metric-note">
              {hasLiveVolume ? 'Live gross margin' : '+22.1%, 2.31% net take rate'}
            </p>
          </div>

          <div className="exec-sub-cell">
            <div className="exec-metric-head">
              <span className="exec-metric-label">Active customers</span>
              <button
                type="button"
                className="exec-def-btn"
                aria-label="Active customers definition"
                onClick={() =>
                  openDefinition(
                    'Active customers',
                    'Distinct retail and institutional accounts that completed at least one funded transaction (wallet deposit, exchange swap, stock buy or sell, or bill payment) in the rolling window.',
                    'Customer identity and ledger metrics'
                  )
                }
              >
                <i className="ti ti-help-circle" aria-hidden="true" />
              </button>
            </div>
            <p className="exec-sub-value">18,490</p>
            <p className="exec-metric-note">+1,410 new</p>
          </div>

          <div className="exec-sub-cell">
            <div className="exec-metric-head">
              <span className="exec-metric-label">Payment success rate</span>
              <button
                type="button"
                className="exec-def-btn"
                aria-label="Payment success rate definition"
                onClick={() =>
                  openDefinition(
                    'Payment success rate',
                    'The proportion of initiating user payouts and settlements that reach terminal completed status without human intervention or failure. Average delivery time measures the delta from quote acceptance to destination provider confirmation.',
                    'Platform observability engine'
                  )
                }
              >
                <i className="ti ti-help-circle" aria-hidden="true" />
              </button>
            </div>
            <p className="exec-sub-value">99.42%</p>
            <p className="exec-metric-note is-muted">4.8m average delivery</p>
          </div>
        </div>
      </section>

      <section className="exec-sheet">
        <div className="exec-sheet-head">
          <h2>Quarterly targets</h2>
          <span className="exec-sheet-meta">78% overall attainment</span>
        </div>
        <div className="exec-sheet-body">
          <div className="exec-targets">
            {TARGETS.map((target) => (
              <div key={target.label}>
                <div className="exec-target-top">
                  <span className="exec-target-label">{target.label}</span>
                  <span className="exec-target-val">{target.value}</span>
                </div>
                <div className="exec-bar">
                  <div
                    className="exec-bar-fill"
                    role="progressbar"
                    aria-label={`${target.label} progress`}
                    aria-valuenow={target.pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    style={{ width: `${target.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="exec-grid-2">
        <section className="exec-sheet">
          <div className="exec-sheet-head">
            <h2>Revenue and costs</h2>
          </div>
          <div className="exec-table-wrap">
            <table className="exec-table">
              <thead>
                <tr>
                  <th>Stream</th>
                  <th className="is-num">Gross</th>
                  <th className="is-num">Provider cost</th>
                  <th className="is-num">Net margin</th>
                </tr>
              </thead>
              <tbody>
                {REVENUE_STREAMS.map((row) => (
                  <tr key={row.name}>
                    <td>
                      <div className="exec-row-title">{row.name}</div>
                      <div className="exec-row-sub">{row.detail}</div>
                    </td>
                    <td className="is-num">{row.gross}</td>
                    <td className="is-num">{row.cost}</td>
                    <td className="is-num">
                      <span className="exec-val-ok">{row.margin}</span>
                      <span className="exec-margin-pct">{row.pct}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="exec-sheet">
          <div className="exec-sheet-head">
            <h2>Treasury and customer funds</h2>
          </div>
          <div className="exec-reserve-strip">
            <span className="exec-reserve-label">Customer funds in segregated trust (100% owed)</span>
            <span className="exec-reserve-val">$8,450,120</span>
          </div>
          <div className="exec-table-wrap">
            <table className="exec-table">
              <thead>
                <tr>
                  <th>Custodian</th>
                  <th>Currency</th>
                  <th className="is-num">Balance</th>
                  <th className="is-num">Runway</th>
                </tr>
              </thead>
              <tbody>
                {CUSTODIANS.map((row) => (
                  <tr key={row.name}>
                    <td>
                      <div className="exec-row-title">{row.name}</div>
                      <div className="exec-row-sub">{row.detail}</div>
                    </td>
                    <td>{row.currency}</td>
                    <td className="is-num">{row.balance}</td>
                    <td className="is-num">
                      <span className={row.warn ? 'exec-val-warn' : 'exec-val-ok'}>{row.runway}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="exec-grid-split">
        <section className="exec-sheet">
          <div className="exec-sheet-head">
            <h2>Customer retention</h2>
          </div>
          <div className="exec-sheet-body">
            <div className="exec-funnel">
              {FUNNEL_STAGES.map((stage) => (
                <div key={stage.label}>
                  <div className="exec-funnel-head">
                    <span className="exec-target-label">{stage.label}</span>
                    <div className="exec-funnel-stats">
                      <span className="exec-funnel-count">{stage.count}</span>
                      <span className="exec-funnel-share">{stage.share}</span>
                    </div>
                  </div>
                  <div className="exec-bar">
                    <div
                      className="exec-bar-fill"
                      role="progressbar"
                      aria-label={`${stage.label} conversion`}
                      aria-valuenow={stage.pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      style={{ width: `${stage.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="exec-sheet">
          <div className="exec-sheet-head">
            <h2>Risk and compliance</h2>
            <Link href="/admin/compliance" className="exec-sheet-link">
              Open compliance
            </Link>
          </div>
          <div className="exec-risk-list">
            {liveRiskItems.map((item) => (
              <div key={item.label} className="exec-risk-row">
                <span className="exec-risk-label">{item.label}</span>
                <span
                  className={
                    item.tone === 'warn'
                      ? 'exec-risk-val exec-val-warn'
                      : item.tone === 'ok'
                        ? 'exec-risk-val exec-val-ok'
                        : 'exec-risk-val'
                  }
                >
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="exec-sheet">
        <div className="exec-sheet-head">
          <label htmlFor="commentary" className="exec-section-title">
            Board commentary
          </label>
          <button type="button" className="btn btn-primary" onClick={handleSaveDraft}>
            Save draft
          </button>
        </div>
        <div className="exec-sheet-body">
          {notice && (
            <p className="exec-notice" role="status">
              {notice}
            </p>
          )}
          <textarea
            id="commentary"
            className="exec-commentary-area"
            rows={4}
            value={boardCommentary}
            onChange={(event) => {
              setBoardCommentary(event.target.value);
              setNotice('');
            }}
          />
          <p className="exec-print-commentary">{boardCommentary}</p>
        </div>
      </section>

      {definition && (
        <Modal title={definition.title} open onClose={() => setDefinition(null)}>
          <p>{definition.definition}</p>
          <span className="text-muted">Source: {definition.source}</span>
        </Modal>
      )}
    </div>
  );
}
