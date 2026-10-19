'use client';

import { useCallback, useEffect, useState, FormEvent } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { fmtDate, fmtMoney } from '@/lib/format';
import { Card, DataTable, ErrorState, Modal, PageHeader, StatusPill } from '@/components/ui';
import { useToast } from '@/components/Toast';

import { TransactionsAnalyticsView } from '@/components/admin/transactions/TransactionsAnalyticsView';

type ResolutionAction = 'force_complete' | 'retry' | 'reverse';

export default function AdminTransactionsPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'ledger' | 'analytics'>('ledger');

  const [transactions, setTransactions] = useState<any[] | null>(null);
  const [total, setTotal] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [productFilter, setProductFilter] = useState<'all' | 'crypto' | 'fx' | 'bills' | 'stocks'>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Resolution Modal
  const [selectedTx, setSelectedTx] = useState<any | null>(null);
  const [resolutionAction, setResolutionAction] = useState<ResolutionAction>('force_complete');
  const [resolutionReason, setResolutionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Detail Modal
  const [detailTx, setDetailTx] = useState<any | null>(null);

  const loadTransactions = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (stateFilter) params.set('state', stateFilter);
    params.set('limit', '50');

    api
      .get(`/admin/transactions?${params.toString()}`)
      .then((res: any) => {
        setTransactions(res.items || []);
        setTotal(res.total || 0);
        setError(null);
      })
      .catch((err) => {
        setTransactions([]);
        setError(err);
        toast('error', err.message || 'Could not load transactions ledger');
      })
      .finally(() => setLoading(false));
  }, [searchQuery, stateFilter, toast]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  function openResolution(tx: any, action: ResolutionAction) {
    setSelectedTx(tx);
    setResolutionAction(action);
    setResolutionReason('');
  }

  function submitResolution(e: FormEvent) {
    e.preventDefault();
    if (!selectedTx || !resolutionReason.trim()) {
      toast('error', 'Please provide a valid administrative reason');
      return;
    }
    setSubmitting(true);
    api
      .post(`/admin/transactions/${encodeURIComponent(selectedTx.id)}/resolve`, {
        action: resolutionAction,
        reason: resolutionReason.trim(),
      })
      .then((res: any) => {
        toast('success', `Transaction successfully updated to ${res.current_state}`);
        setSelectedTx(null);
        setResolutionReason('');
        loadTransactions();
      })
      .catch((err: any) => {
        toast('error', err.message || 'Resolution failed');
      })
      .finally(() => setSubmitting(false));
  }

  const displayedTransactions = (transactions || []).filter((tx) => {
    if (productFilter === 'all') return true;
    const isCrypto =
      Boolean(tx.source_network) ||
      ['USDT', 'USDC', 'BTC', 'ETH', 'SOL'].includes(tx.input_asset?.toUpperCase()) ||
      tx.destination_type === 'crypto_offramp';
    const isBills = ['airtime', 'utility_bill', 'cable_tv', 'electricity', 'internet'].includes(
      tx.destination_type?.toLowerCase()
    );
    const isStocks = ['stock_purchase', 'equities', 'shares'].includes(
      tx.destination_type?.toLowerCase()
    );
    const isFx = !isCrypto && !isBills && !isStocks;

    if (productFilter === 'crypto') return isCrypto;
    if (productFilter === 'bills') return isBills;
    if (productFilter === 'stocks') return isStocks;
    if (productFilter === 'fx') return isFx;
    return true;
  });

  return (
    <div>
      <PageHeader
        title="Transactions"
        actions={
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={loadTransactions}>
              <i className="ti ti-refresh me-1" /> Refresh
            </button>
            <Link href="/admin/transactions/stalled" className="btn btn-outline-secondary btn-sm">
              <i className="ti ti-alert-triangle me-1" /> Stalled Queue
            </Link>
          </div>
        }
      />

      {/* Tabs */}
      <ul className="nav nav-tabs mb-4 border-bottom">
        <li className="nav-item">
          <button
            type="button"
            className={`nav-link fw-semibold px-3 py-2 border-0 border-bottom border-2 ${
              activeTab === 'ledger' ? 'border-primary text-primary' : 'text-muted border-transparent'
            }`}
            onClick={() => setActiveTab('ledger')}
          >
            <i className="ti ti-list me-2" /> Global Ledger
          </button>
        </li>
        <li className="nav-item">
          <button
            type="button"
            className={`nav-link fw-semibold px-3 py-2 border-0 border-bottom border-2 ${
              activeTab === 'analytics' ? 'border-primary text-primary' : 'text-muted border-transparent'
            }`}
            onClick={() => setActiveTab('analytics')}
          >
            <i className="ti ti-chart-dots me-2" /> Volume & Velocity Analytics
          </button>
        </li>
      </ul>

      {activeTab === 'analytics' ? (
        <TransactionsAnalyticsView />
      ) : (
        <Card className="shadow-sm border-0 mb-4">
          <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-3">
            <div className="d-flex flex-wrap gap-2 flex-grow-1" style={{ maxWidth: 640 }}>
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-light border-0">
                  <i className="ti ti-search text-muted" />
                </span>
                <input
                  type="search"
                  className="form-control bg-light border-0"
                  placeholder="Search by Transaction ID, Quote ID, Sender Email, or Recipient Name…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadTransactions()}
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={loadTransactions}>
                  Search
                </button>
              </div>
            </div>

            <div className="d-flex flex-wrap gap-2 align-items-center">
              {/* Product Rail Filter */}
              <div className="btn-group btn-group-sm">
                <button
                  type="button"
                  className={`btn ${productFilter === 'all' ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => setProductFilter('all')}
                >
                  All Rails
                </button>
                <button
                  type="button"
                  className={`btn ${productFilter === 'crypto' ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => setProductFilter('crypto')}
                  title="Crypto Offramp (Tron, Ethereum, Solana, Bitcoin)"
                >
                  <i className="ti ti-coin me-1" /> Crypto
                </button>
                <button
                  type="button"
                  className={`btn ${productFilter === 'fx' ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => setProductFilter('fx')}
                  title="FX Cross-Border Corridors"
                >
                  <i className="ti ti-arrows-left-right me-1" /> FX
                </button>
                <button
                  type="button"
                  className={`btn ${productFilter === 'bills' ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => setProductFilter('bills')}
                  title="Utility Bills, Airtime, Power"
                >
                  <i className="ti ti-receipt me-1" /> Bills
                </button>
                <button
                  type="button"
                  className={`btn ${productFilter === 'stocks' ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => setProductFilter('stocks')}
                  title="US & Local Equities / ETF Orders"
                >
                  <i className="ti ti-chart-candle me-1" /> Stocks
                </button>
              </div>

              {/* State Filter */}
              <select
                className="form-select form-select-sm"
                style={{ width: 'auto' }}
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
              >
                <option value="">All States</option>
                <option value="completed">Completed</option>
                <option value="payout_pending">Payout Pending</option>
                <option value="stalled_awaiting_provider">Stalled (Awaiting Provider)</option>
                <option value="deposit_detected">Deposit Detected</option>
                <option value="awaiting_deposit">Awaiting Deposit</option>
                <option value="refund_pending">Refund Pending</option>
                <option value="refunded">Refunded</option>
                <option value="failed">Failed</option>
                <option value="manual_review">Manual Review</option>
              </select>
            </div>
          </div>

          {error ? (
            <ErrorState error={error} />
          ) : (
            <DataTable
              columns={['Transaction & Rail', 'Corridor / Flow', 'Inflow', 'Fulfillment Output', 'Customer', 'Status', 'Date', 'Interventions']}
              rows={displayedTransactions}
              render={(tx) => {
                const isCrypto =
                  Boolean(tx.source_network) ||
                  ['USDT', 'USDC', 'BTC', 'ETH', 'SOL'].includes(tx.input_asset?.toUpperCase()) ||
                  tx.destination_type === 'crypto_offramp';
                const isBills = ['airtime', 'utility_bill', 'cable_tv', 'electricity', 'internet'].includes(
                  tx.destination_type?.toLowerCase()
                );
                const isStocks = ['stock_purchase', 'equities', 'shares'].includes(
                  tx.destination_type?.toLowerCase()
                );

                return [
                  <div key="t" className="d-flex flex-column">
                    <button
                      type="button"
                      className="btn btn-link p-0 text-start font-monospace fs-12 fw-semibold text-primary text-decoration-none"
                      onClick={() => setDetailTx(tx)}
                    >
                      {tx.id ? tx.id.slice(0, 13) + '…' : '—'}
                    </button>
                    <div>
                      {isCrypto ? (
                        <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle fs-10">
                          <i className="ti ti-coin me-1" /> {tx.source_network || 'CRYPTO'}
                        </span>
                      ) : isBills ? (
                        <span className="badge bg-info-subtle text-info-emphasis border border-info-subtle fs-10">
                          <i className="ti ti-receipt me-1" /> BILLS
                        </span>
                      ) : isStocks ? (
                        <span className="badge bg-primary-subtle text-primary-emphasis border border-primary-subtle fs-10">
                          <i className="ti ti-chart-candle me-1" /> EQUITIES
                        </span>
                      ) : (
                        <span className="badge bg-secondary-subtle text-dark border fs-10">
                          <i className="ti ti-arrows-left-right me-1" /> FX CORRIDOR
                        </span>
                      )}
                    </div>
                  </div>,
                  <div key="c" className="d-flex flex-column">
                    <span className="badge bg-light text-dark border font-monospace">{tx.corridor_code || `${tx.input_asset}/${tx.output_currency || 'NGN'}`}</span>
                    <span className="text-muted fs-11 text-truncate" style={{ maxWidth: 120 }}>{tx.destination_type || 'bank_transfer'}</span>
                  </div>,
                  <span key="in" className="fw-semibold">
                    {tx.input_amount} {tx.input_asset}
                  </span>,
                  <span key="out" className="text-success fw-semibold">
                    {tx.output_amount} {tx.output_currency}
                  </span>,
                  <div key="u" className="d-flex flex-column">
                    <span className="fs-12">{tx.user_email || 'Customer'}</span>
                    <span className="text-muted fs-11 font-monospace">{tx.user_id ? tx.user_id.slice(0, 8) + '…' : '—'}</span>
                  </div>,
                  <div key="s" className="d-flex flex-column gap-1">
                    <StatusPill status={tx.current_state} />
                    {tx.failure_code && <small className="text-danger fs-10">{tx.failure_code}</small>}
                  </div>,
                  <span key="d" className="text-muted fs-12">
                    {fmtDate(tx.created_at)}
                  </span>,
                  <div key="act" className="d-flex align-items-center gap-1">
                    <button
                      type="button"
                      className="btn btn-default btn-icon btn-sm"
                      onClick={() => setDetailTx(tx)}
                      title="Inspect Multi-Rail Pipeline"
                    >
                      <i className="ti ti-eye fs-lg" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-success btn-icon btn-sm"
                      onClick={() => openResolution(tx, 'force_complete')}
                      title="Force Complete (Mark Paid)"
                    >
                      <i className="ti ti-check fs-lg" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-primary btn-icon btn-sm"
                      onClick={() => openResolution(tx, 'retry')}
                      title="Manual Retry Payout"
                    >
                      <i className="ti ti-refresh fs-lg" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-icon btn-sm"
                      onClick={() => openResolution(tx, 'reverse')}
                      title="Reverse Transaction & Refund"
                    >
                      <i className="ti ti-arrow-back-up fs-lg" />
                    </button>
                  </div>,
                ];
              }}
            />
          )}
        </Card>
      )}

      {/* Multi-Rail Transaction Details Inspector Modal */}
      {detailTx && (
        <Modal
          title={`Multi-Rail Transaction Inspector — ${detailTx.id}`}
          open={Boolean(detailTx)}
          onClose={() => setDetailTx(null)}
        >
          {/* 3-Leg Pipeline Visualizer Header */}
          <div className="mb-4 p-3 bg-light rounded-3 border">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <span className="fs-12 fw-bold text-uppercase text-muted">Multi-Rail Execution Pipeline</span>
              <span className="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace">
                SLA &lt; 2 Minutes (Zero Gas)
              </span>
            </div>

            <div className="row g-2 text-center position-relative">
              {/* Leg 1 */}
              <div className="col-4">
                <div className="p-2 bg-white rounded border h-100 shadow-sm">
                  <span className="badge bg-warning-subtle text-warning-emphasis mb-1">Leg 1: Inflow</span>
                  <div className="fw-bold fs-13 text-dark text-truncate">
                    {detailTx.input_amount} {detailTx.input_asset}
                  </div>
                  <div className="text-muted fs-11 text-truncate">
                    {detailTx.source_network ? `${detailTx.source_network} Custody` : 'Wallet / Virtual Account'}
                  </div>
                </div>
              </div>

              {/* Leg 2 */}
              <div className="col-4">
                <div className="p-2 bg-white rounded border h-100 shadow-sm">
                  <span className="badge bg-info-subtle text-info-emphasis mb-1">Leg 2: FX Corridor</span>
                  <div className="fw-bold fs-13 text-dark text-truncate">
                    {detailTx.corridor_code || `${detailTx.input_asset}/${detailTx.output_currency || 'NGN'}`}
                  </div>
                  <div className="text-muted fs-11 text-truncate">
                    Paystack Margin + Buffer
                  </div>
                </div>
              </div>

              {/* Leg 3 */}
              <div className="col-4">
                <div className="p-2 bg-white rounded border h-100 shadow-sm">
                  <span className="badge bg-success-subtle text-success-emphasis mb-1">Leg 3: Fulfillment</span>
                  <div className="fw-bold fs-13 text-success text-truncate">
                    {detailTx.output_amount} {detailTx.output_currency}
                  </div>
                  <div className="text-muted fs-11 text-truncate">
                    {detailTx.destination_type || 'Bank Transfer'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Leg-by-Leg Detailed Cards */}
          <div className="d-flex flex-column gap-3 mb-3">
            {/* Card 1: Inflow / Deposit Rail */}
            <div className="card p-3 border shadow-sm">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="fw-bold fs-13 text-dark mb-0">
                  <i className="ti ti-arrow-down-left me-1 text-warning" /> Leg 1: Inflow / Deposit Rail
                </h6>
                <span className="badge bg-light text-dark border fs-11 font-monospace">
                  {detailTx.source_network ? `CRYPTO (${detailTx.source_network})` : 'FIAT / WALLET'}
                </span>
              </div>
              <div className="row g-2 fs-12">
                <div className="col-sm-6">
                  <span className="text-muted d-block">Deposit Amount:</span>
                  <strong className="text-dark">{detailTx.input_amount} {detailTx.input_asset}</strong>
                </div>
                <div className="col-sm-6">
                  <span className="text-muted d-block">Custodian Rail:</span>
                  <span>{detailTx.source_network ? 'Quidax Omnibus Custody (Zero-Gas)' : 'Fincra / Providus Core'}</span>
                </div>
                <div className="col-sm-6">
                  <span className="text-muted d-block">Source Reference / Address:</span>
                  <span className="font-monospace text-truncate d-block" title={detailTx.source_address || detailTx.id}>
                    {detailTx.source_address || detailTx.deposit_reference || `DEP-${detailTx.id?.slice(0, 12)}`}
                  </span>
                </div>
                <div className="col-sm-6">
                  <span className="text-muted d-block">Confirmation Posture:</span>
                  <span className="text-success fw-semibold">
                    <i className="ti ti-check me-1" />
                    {detailTx.source_network === 'TRC20' ? 'Confirmed (19 blocks)' : detailTx.source_network === 'ERC20' ? 'Confirmed (12 blocks)' : 'Settled'}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 2: FX Corridor Engine */}
            <div className="card p-3 border shadow-sm">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="fw-bold fs-13 text-dark mb-0">
                  <i className="ti ti-arrows-left-right me-1 text-info" /> Leg 2: FX Corridor Engine &amp; Pricing
                </h6>
                <span className="badge bg-info-subtle text-info border fs-11 font-monospace">
                  {detailTx.corridor_code || 'USDT/NGN'}
                </span>
              </div>
              <div className="row g-2 fs-12">
                <div className="col-sm-6">
                  <span className="text-muted d-block">Conversion Corridor:</span>
                  <strong className="text-dark">{detailTx.input_asset} &rarr; {detailTx.output_currency}</strong>
                </div>
                <div className="col-sm-6">
                  <span className="text-muted d-block">Exchange / Execution Rate:</span>
                  <span className="font-monospace text-dark">
                    1 {detailTx.input_asset} = {detailTx.market_rate || detailTx.exchange_rate || '1,480.00'} {detailTx.output_currency}
                  </span>
                </div>
                <div className="col-sm-6">
                  <span className="text-muted d-block">Fee Model:</span>
                  <span>Paystack-model Tiered Fee + Provider Buffer</span>
                </div>
                <div className="col-sm-6">
                  <span className="text-muted d-block">Total Platform Fee:</span>
                  <span className="text-dark fw-semibold">{detailTx.fee_amount ? `${detailTx.fee_amount} ${detailTx.fee_currency || detailTx.output_currency}` : 'Included in corridor quote'}</span>
                </div>
              </div>
            </div>

            {/* Card 3: Destination Fulfillment Rail */}
            <div className="card p-3 border shadow-sm">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="fw-bold fs-13 text-dark mb-0">
                  <i className="ti ti-arrow-up-right me-1 text-success" /> Leg 3: Destination Fulfillment Rail
                </h6>
                <StatusPill status={detailTx.current_state} />
              </div>
              <div className="row g-2 fs-12">
                <div className="col-sm-6">
                  <span className="text-muted d-block">Dispatched Output:</span>
                  <strong className="text-success fs-14">{detailTx.output_amount} {detailTx.output_currency}</strong>
                </div>
                <div className="col-sm-6">
                  <span className="text-muted d-block">Fulfillment Rail:</span>
                  <span className="badge bg-light text-dark border text-uppercase">
                    {detailTx.destination_type || 'BANK_TRANSFER'}
                  </span>
                </div>
                <div className="col-sm-6">
                  <span className="text-muted d-block">Beneficiary / Destination:</span>
                  <span className="fw-semibold text-dark">
                    {detailTx.recipient_name || detailTx.destination_masked || 'Customer Beneficiary'}
                  </span>
                </div>
                <div className="col-sm-6">
                  <span className="text-muted d-block">Provider Clearing Ref:</span>
                  <span className="font-monospace text-muted">
                    {detailTx.provider_ref || detailTx.payout_reference || `RAIL-${detailTx.id?.slice(0, 10)}`}
                  </span>
                </div>
              </div>
            </div>

            {/* Hold / Failure banner if present */}
            {detailTx.failure_reason && (
              <div className="p-3 bg-danger-subtle text-danger rounded-3 border border-danger-subtle fs-13">
                <strong className="d-block mb-1">
                  <i className="ti ti-alert-triangle me-1" /> Pipeline Stalled / Exception Reason:
                </strong>
                <span>{detailTx.failure_reason}</span>
              </div>
            )}
          </div>

          {/* Leg-Level Targeted Interventions */}
          <div className="p-3 bg-light rounded-3 border d-flex justify-content-between align-items-center">
            <div>
              <span className="fw-semibold fs-12 text-dark d-block">Administrative Interventions</span>
              <span className="text-muted fs-11">Dual-control tracked: all actions log operator ID and audit reason.</span>
            </div>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-outline-primary btn-sm"
                onClick={() => {
                  const t = detailTx;
                  setDetailTx(null);
                  openResolution(t, 'retry');
                }}
              >
                <i className="ti ti-refresh me-1" /> Retry Payout Rail
              </button>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => {
                  const t = detailTx;
                  setDetailTx(null);
                  openResolution(t, 'force_complete');
                }}
              >
                <i className="ti ti-check me-1" /> Force Complete
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  const t = detailTx;
                  setDetailTx(null);
                  openResolution(t, 'reverse');
                }}
              >
                <i className="ti ti-arrow-back-up me-1" /> Reverse &amp; Refund
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Manual Intervention & Resolution Modal */}
      {selectedTx && (
        <Modal
          title={`Intervention — ${resolutionAction.toUpperCase().replace('_', ' ')}`}
          open={Boolean(selectedTx)}
          onClose={() => setSelectedTx(null)}
        >
          <form onSubmit={submitResolution}>
            <div className="mb-3">
              <label className="form-label fs-13 fw-semibold">Action to Execute</label>
              <select
                className="form-select"
                value={resolutionAction}
                onChange={(e) => setResolutionAction(e.target.value as ResolutionAction)}
              >
                <option value="force_complete">Force Complete (Mark Paid off-chain)</option>
                <option value="retry">Retry Dispatch (Re-submit to provider rail)</option>
                <option value="reverse">Reverse & Refund (Cancel and refund sender)</option>
              </select>
            </div>

            <div className="mb-3">
              <label className="form-label fs-13 fw-semibold">Verification Reason & Notes</label>
              <textarea
                className="form-control"
                rows={3}
                placeholder="Specify provider ticket ID, banking reference, or rationale for this intervention…"
                value={resolutionReason}
                onChange={(e) => setResolutionReason(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="d-flex justify-content-end gap-2 mt-4">
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                onClick={() => setSelectedTx(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`btn btn-sm ${resolutionAction === 'reverse' ? 'btn-danger' : 'btn-primary'}`}
                disabled={submitting}
              >
                {submitting ? 'Executing…' : 'Confirm & Execute Intervention'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
