'use client';

import { useCallback, useEffect, useState, useRef, FormEvent } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Card, DataTable, ErrorState, Modal, PageHeader, StatusPill } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, appendDateParams, inDateRange } from '@/lib/dateFilter';
import { useToast } from '@/components/Toast';

import { TransactionsAnalyticsView } from '@/components/admin/transactions/TransactionsAnalyticsView';

type ResolutionAction = 'force_complete' | 'retry' | 'reverse';

export default function AdminTransactionsPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'ledger' | 'analytics'>('ledger');

  const [transactions, setTransactions] = useState<any[] | null>(null);
  const request = useRef(0);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [productFilter, setProductFilter] = useState<'all' | 'crypto' | 'fx' | 'bills' | 'stocks'>('all');
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);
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
    const current = ++request.current;
    setLoading(true);
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (stateFilter) params.set('state', stateFilter);
    appendDateParams(params, dateRange);
    params.set('limit', '50');
    params.set('offset', String(offset));

    api
      .get(`/admin/transactions?${params.toString()}`)
      .then((res: any) => {
        if (current !== request.current) return;
        setTransactions(res.items || []);
        setTotal(res.total || 0);
        setError(null);
      })
      .catch((err) => {
        if (current !== request.current) return;
        setTransactions([]);
        setError(err);
        toast('error', err.message || 'Could not load transactions ledger');
      })
      .finally(() => { if (current === request.current) setLoading(false); });
  }, [searchQuery, stateFilter, dateRange, offset, toast]);

  useEffect(() => {
    const timer = window.setTimeout(loadTransactions, searchQuery ? 250 : 0);
    return () => { window.clearTimeout(timer); request.current++; };
  }, [loadTransactions, searchQuery]);

  useEffect(() => {
    setSearchQuery(new URLSearchParams(location.search).get('q') ?? '');
  }, []);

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
    if (!inDateRange(tx.created_at, dateRange)) return false;
    if (process.env.NEXT_PUBLIC_API_MOCK === '1') {
      if (stateFilter && tx.current_state !== stateFilter) return false;
      if (![tx.id, tx.quote_id, tx.user_email, tx.recipient_name].join(' ').toLowerCase().includes(searchQuery.trim().toLowerCase())) return false;
    }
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
    <div className="desk ledger">
      <PageHeader
        title="Transactions"
        actions={
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-outline-secondary btn-sm" title="Refresh" aria-label="Refresh" disabled={loading} onClick={loadTransactions}>
              <i className="ti ti-refresh" aria-hidden="true" />
            </button>
            <Link href="/admin/transactions/stalled" className="btn btn-outline-secondary btn-sm">
              Stalled payments
            </Link>
          </div>
        }
      />

      <div className="work-filter mb-3" role="group" aria-label="View">
        <button aria-pressed={activeTab === 'ledger'} onClick={() => setActiveTab('ledger')}>Ledger</button>
        <button aria-pressed={activeTab === 'analytics'} onClick={() => setActiveTab('analytics')}>Analytics</button>
      </div>
      {activeTab === 'analytics' ? <TransactionsAnalyticsView /> : (
        <Card>
          <div className="desk-filters mb-3">
            <input type="search" className="form-control" aria-label="Search transactions"
              placeholder="Search by customer email, recipient, or reference" value={searchQuery}
              onChange={e => { setOffset(0); setSearchQuery(e.target.value); }} />
            <DateRangeFilter
              value={dateRange}
              ariaLabel="Filter transactions by date"
              onChange={(next) => { setOffset(0); setDateRange(next); }}
            />
            <label>Product (this page)
              <select className="form-select" value={productFilter}
                onChange={e => setProductFilter(e.target.value as typeof productFilter)}>
                <option value="all">All products</option>
                <option value="crypto">Crypto</option>
                <option value="fx">FX</option>
                <option value="bills">Bills</option>
                <option value="stocks">Stocks</option>
              </select>
            </label>
            <label>Status
              <select className="form-select" value={stateFilter}
                onChange={e => { setOffset(0); setStateFilter(e.target.value); }}>
                <option value="">All statuses</option>
                <option value="completed">Completed</option>
                <option value="payout_pending">Payout pending</option>
                <option value="stalled_awaiting_provider">Waiting for provider</option>
                <option value="deposit_detected">Deposit detected</option>
                <option value="awaiting_deposit">Awaiting deposit</option>
                <option value="refund_pending">Refund pending</option>
                <option value="refunded">Refunded</option>
                <option value="failed">Failed</option>
                <option value="manual_review">Manual review</option>
              </select>
            </label>
            <button className="btn btn-outline-secondary" disabled={!searchQuery && !stateFilter && productFilter === 'all'}
              onClick={() => { setSearchQuery(''); setStateFilter(''); setProductFilter('all'); setOffset(0); }}>Reset</button>
          </div>
          {error ? <ErrorState error={error} /> : (
            <DataTable
              columns={['Transaction', 'Customer', 'Inflow', 'Payout', 'Status', 'Date', 'Actions']}
              rows={transactions === null ? null : displayedTransactions}
              emptyTitle="No matching transactions"
              emptyHint="Try another search or reset the filters."
              render={tx => [
                <div key="id">
                  <button type="button" className="btn btn-link p-0 text-start" onClick={() => setDetailTx(tx)}>{tx.id}</button>
                  <small className="text-muted d-block">{tx.source_network || tx.corridor_code}</small>
                </div>,
                <span key="user">{tx.user_email || tx.user_id || '—'}</span>,
                <strong key="in">{tx.input_amount} {tx.input_asset}</strong>,
                <strong key="out">{tx.output_amount} {tx.output_currency}</strong>,
                <div key="state"><StatusPill status={tx.current_state} />{tx.failure_code && <small className="d-block text-danger">{tx.failure_code}</small>}</div>,
                fmtDate(tx.created_at),
                <button key="act" type="button" className="btn btn-light btn-sm" onClick={() => setDetailTx(tx)}>Details</button>,
              ]}
            />
          )}
          {!error && total > 50 && <div className="ops-tools mt-3">
            <button className="btn btn-light" disabled={!offset || loading} onClick={() => setOffset(offset - 50)}>Previous</button>
            {offset + 1}–{Math.min(offset + 50, total)} of {total}
            <button className="btn btn-light" disabled={offset + 50 >= total || loading} onClick={() => setOffset(offset + 50)}>Next</button>
          </div>}
        </Card>
      )}

      {detailTx && (
        <Modal title={`Transaction ${detailTx.id}`} open onClose={() => setDetailTx(null)} width="600px">
          <div className="transfer-pair">
            <div>Inflow<strong>{detailTx.input_amount} {detailTx.input_asset}</strong></div>
            <div>Payout<strong>{detailTx.output_amount} {detailTx.output_currency}</strong></div>
          </div>
          <dl className="review-fields">
            <dt>Status</dt><dd><StatusPill status={detailTx.current_state} /></dd>
            <dt>Created</dt><dd>{fmtDate(detailTx.created_at, true)}</dd>
            <dt>Customer</dt><dd>{detailTx.user_email || detailTx.user_id || '—'}</dd>
            <dt>Recipient</dt><dd>{detailTx.recipient_name || detailTx.destination_masked || '—'}</dd>
            <dt>Source</dt><dd>{detailTx.source_network || detailTx.corridor_code || '—'}</dd>
            <dt>Deposit reference</dt><dd>{detailTx.source_address || detailTx.deposit_reference || '—'}</dd>
            <dt>Exchange rate</dt><dd>{detailTx.market_rate ?? detailTx.exchange_rate ?? '—'}</dd>
            <dt>Fee</dt><dd>{detailTx.fee_amount == null ? '—' : `${detailTx.fee_amount} ${detailTx.fee_currency || ''}`}</dd>
            <dt>Payout method</dt><dd>{(detailTx.destination_type || detailTx.payout_mode || '—').replaceAll('_', ' ')}</dd>
            <dt>Provider reference</dt><dd>{detailTx.provider_ref || detailTx.payout_reference || '—'}</dd>
          </dl>
          {detailTx.failure_reason && <p className="text-danger">{detailTx.failure_reason}</p>}
          <div className="ops-tools border-top pt-3">
            <div className="ops-tools">
              <button
                type="button"
                className="btn btn-outline-primary btn-sm"
                onClick={() => {
                  const t = detailTx;
                  setDetailTx(null);
                  openResolution(t, 'retry');
                }}
              >
                Retry payout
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
                Mark as paid externally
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
                Reverse and refund
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Manual Intervention & Resolution Modal */}
      {selectedTx && (
        <Modal
          title={`Payment ${selectedTx.id}`}
          open={Boolean(selectedTx)}
          onClose={() => setSelectedTx(null)}
        >
          <form onSubmit={submitResolution}>
            <p className="fw-bold">{selectedTx.output_amount} {selectedTx.output_currency} · {selectedTx.recipient_name || selectedTx.user_email || selectedTx.user_id}</p>
            <div className="mb-3">
              <label className="form-label fs-13 fw-semibold" htmlFor="payment-action">Action</label>
              <select id="payment-action"
                className="form-select"
                value={resolutionAction}
                onChange={(e) => setResolutionAction(e.target.value as ResolutionAction)}
              >
                <option value="force_complete">Mark as paid externally</option>
                <option value="retry">Retry payout</option>
                <option value="reverse">Reverse and refund</option>
              </select>
              <p className="mt-2 text-danger" role="status">
                {resolutionAction === 'retry' ? 'Check the provider first to avoid paying twice.' :
                  resolutionAction === 'reverse' ? 'This reverses the payment and refunds the sender.' :
                  'Only confirm if the recipient has received the money.'}
              </p>
            </div>

            <div className="mb-3">
              <label className="form-label fs-13 fw-semibold" htmlFor="payment-reason">Reason</label>
              <textarea id="payment-reason"
                className="form-control"
                rows={3}
                placeholder="Ticket or bank reference"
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
                {submitting ? 'Executing…' : resolutionAction === 'retry' ? 'Retry payout' : resolutionAction === 'reverse' ? 'Reverse and refund' : 'Mark as paid externally'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
