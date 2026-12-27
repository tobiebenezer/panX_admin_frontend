'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { api, listOf } from '@/lib/api';
import { PageHeader, Modal } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, inDateRange } from '@/lib/dateFilter';
import { fmtMoney, fmtNum } from '@/lib/format';
import { useToast } from '@/components/Toast';
import { INITIAL_RECONCILIATION, HoldingReconciliationRow, BrokerPartnerId } from '@/lib/investmentConsoleData';

export default function HoldingsReconciliationPage() {
  const { toast } = useToast();
  const isMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
  const [reconciliation, setReconciliation] = useState<HoldingReconciliationRow[]>(isMock ? INITIAL_RECONCILIATION : []);
  const [reconError, setReconError] = useState<string | null>(null);
  const loadReconciliation = useCallback(() => {
    setReconError(null);
    api
      .get('/admin/investments/reconciliation/runs')
      .then((res: any) => {
        const runs = listOf<any>(res, 'runs', 'items');
        if (runs.length > 0) {
          setReconciliation(
            runs.map((r: any, idx: number) => ({
              id: String(r.id || `REC-${idx + 1}`),
              ticker: r.symbol || r.ticker || '—',
              customerName: r.broker_name || 'Custody sweep',
              customerId: r.broker_account_id || '',
              brokerPartner: (r.broker_partner || 'DRIVEWEALTH_US') as BrokerPartnerId,
              ourQty: Number(r.internal_quantity ?? 0),
              brokerQty: Number(r.broker_quantity ?? 0),
              qtyGap: Number(r.quantity_discrepancy ?? 0),
              ourCash: Number(r.internal_cash ?? 0),
              brokerCash: Number(r.broker_cash ?? 0),
              cashGap: Number(r.cash_discrepancy ?? 0),
              status: (String(r.status || 'OPEN').toUpperCase() as HoldingReconciliationRow['status']),
              owner: r.initiated_by || 'System',
              ageDays: r.created_at ? Math.max(0, Math.floor((Date.now() - Date.parse(r.created_at)) / 86400000)) : 0,
              lastAuditedAt: r.updated_at || r.created_at || new Date().toISOString(),
            }))
          );
        } else if (isMock) {
          setReconciliation(INITIAL_RECONCILIATION);
        } else {
          setReconciliation([]);
        }
      })
      .catch((err: any) => {
        if (isMock) setReconciliation(INITIAL_RECONCILIATION);
        else {
          setReconciliation([]);
          setReconError(err?.payload?.error || err?.message || 'Could not load reconciliation runs');
        }
      });
  }, [isMock]);

  useEffect(() => {
    loadReconciliation();
    if (new URLSearchParams(location.search).get('open') === '1') setStatusFilter('OPEN');
  }, [loadReconciliation]);
  const [search, setSearch] = useState('');
  const [brokerFilter, setBrokerFilter] = useState<'ALL' | BrokerPartnerId>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | HoldingReconciliationRow['status']>('ALL');
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);
  const [runningSweep, setRunningSweep] = useState(false);

  const handleRunSweep = async () => {
    if (process.env.NEXT_PUBLIC_API_MOCK !== '1' && !window.confirm('Run reconciliation on live broker accounts?')) return;
    setRunningSweep(true);
    try {
      if (process.env.NEXT_PUBLIC_API_MOCK === '1') return toast('info', 'Simulated reconciliation complete.');
      const res: any = await api.post('/admin/investments/reconciliation/run', {});
      toast('success', `Reconciliation submitted${res?.id ? ': ' + res.id : '.'}`);
    } catch (err: any) {
      const allowMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
      if (allowMock) {
        toast('info', 'Triggered full end-of-day custody sweep with Chapel Hill & DriveWealth (Mock mode).');
      } else {
        toast('error', err?.payload?.error || err?.message || 'Failed to execute reconciliation sweep');
      }
    } finally {
      setRunningSweep(false);
    }
  };

  // Correction Request Modal
  const [correctionModal, setCorrectionModal] = useState<{
    isOpen: boolean;
    row: HoldingReconciliationRow | null;
    reason: string;
    secondApprover: string;
  }>({
    isOpen: false,
    row: null,
    reason: '',
    secondApprover: 'fatima.kyari@apexfinance.internal',
  });

  const filteredRecon = useMemo(() => {
    return reconciliation.filter((r) => {
      const matchSearch =
        r.ticker.toLowerCase().includes(search.toLowerCase()) ||
        r.customerName.toLowerCase().includes(search.toLowerCase()) ||
        r.customerId.toLowerCase().includes(search.toLowerCase()) ||
        r.owner.toLowerCase().includes(search.toLowerCase());
      const matchBroker = brokerFilter === 'ALL' || r.brokerPartner === brokerFilter;
      const matchStatus = statusFilter === 'OPEN' ? r.status !== 'RESOLVED' : statusFilter === 'ALL' || r.status === statusFilter;
      return matchSearch && matchBroker && matchStatus && inDateRange(r.lastAuditedAt, dateRange);
    });
  }, [reconciliation, search, brokerFilter, statusFilter, dateRange]);

  const handleOpenCorrection = (row: HoldingReconciliationRow) => {
    setCorrectionModal({
      isOpen: true,
      row,
      reason: `Adopting broker clearing ledger balance (${row.brokerQty} shares). Platform subledger adjusted per DTC sweep report.`,
      secondApprover: 'fatima.kyari@apexfinance.internal',
    });
  };

  const handleSubmitCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionModal.row) return;
    const targetId = correctionModal.row.id;

    setReconciliation((prev) =>
      prev.map((r) => {
        if (r.id === targetId) {
          return {
            ...r,
            ourQty: r.brokerQty,
            ourCash: r.brokerCash,
            qtyGap: 0,
            cashGap: 0,
            status: 'RESOLVED',
            resolutionNote: `Resolved under dual-control (${correctionModal.secondApprover}): ${correctionModal.reason}`,
          };
        }
        return r;
      })
    );

    toast(
      'success',
      `Reconciliation correction for ${correctionModal.row.ticker} (${correctionModal.row.customerName}) simulated.`
    );
    setCorrectionModal({ isOpen: false, row: null, reason: '', secondApprover: '' });
  };

  return (
    <div>
      <PageHeader
        title="Holdings reconciliation"
        actions={
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              disabled={runningSweep}
              onClick={handleRunSweep}
            >
              <i className={runningSweep ? 'ti ti-loader rotate me-1' : 'ti ti-refresh me-1'} />
              {runningSweep ? 'Sweeping...' : process.env.NEXT_PUBLIC_API_MOCK === '1' ? 'Simulate run' : 'Run live reconciliation'}
            </button>
          </div>
        }
      />

      <p className="text-muted">{isMock ? 'Sample records · Corrections are simulated' : 'Live broker reconciliation runs'}</p>
      {reconError && !isMock && (
        <div className="customers-error mb-3" role="alert">
          <span>{reconError}</span>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={loadReconciliation}>Retry</button>
        </div>
      )}
      <div className="card border-0 shadow-sm mb-4">
        <div className="card-body p-3">
          <div className="row g-2 align-items-center">
            <div className="col-12 col-md-4">
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-light border-end-0">
                  <i className="ti ti-search text-muted" />
                </span>
                <input
                  type="text"
                  className="form-control bg-light border-start-0"
                  placeholder="Search ticker, customer, owner..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="col-6 col-md-3">
              <select
                className="form-select form-select-sm"
                value={brokerFilter}
                onChange={(e) => setBrokerFilter(e.target.value as any)}
              >
                <option value="ALL">All brokers</option>
                <option value="NGX_CHAPEL_HILL">Chapel Hill Denham (NGX)</option>
                <option value="DRIVEWEALTH_US">DriveWealth LLC (US)</option>
              </select>
            </div>
            <div className="col-6 col-md-3">
              <select
                className="form-select form-select-sm"
                aria-label="Status" value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
              >
                <option value="ALL">All statuses</option>
                <option value="OPEN">Open</option>
                <option value="INVESTIGATING">Investigating</option>
                <option value="NEW">New Flag</option>
                <option value="CORRECTION_REQUESTED">Correction Requested</option>
                <option value="RESOLVED">Resolved</option>
              </select>
            </div>
            <div className="col-12 col-md-auto mt-2">
              <DateRangeFilter value={dateRange} onChange={setDateRange} ariaLabel="Filter reconciliation records by date" />
            </div>
            <div className="col-12 col-md-2 text-end">
              <span className="badge bg-light text-muted border px-3 py-2">
                {filteredRecon.length} ledger pairs
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Master Reconciliation Table (Single Responsibility) */}
      <div className="card border-0 shadow-sm">
        <div className="table-responsive">
          <table className="table stack-table table-hover align-middle mb-0 fs-13">
            <thead className="table-light text-muted text-uppercase fs-11">
              <tr>
                <th className="ps-4">Asset</th>
                <th>Client</th>
                <th>Shares</th>
                <th>Broker shares</th>
                <th>Share gap</th>
                <th>Cash gap</th>
                <th>Owner / age</th>
                <th>Status</th>
                <th className="pe-4 text-end">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecon.map((r) => {
                const currency = r.brokerPartner === 'NGX_CHAPEL_HILL' ? 'NGN' : 'USD';
                const hasDiscrepancy = r.qtyGap !== 0 || r.cashGap !== 0;

                return (
                  <tr key={r.id} className={hasDiscrepancy ? 'table-warning-subtle' : ''}>
                    <td data-label="Asset" className="ps-4">
                      <div className="fw-bold text-dark">{r.ticker}</div>
                      <div className="text-muted font-sans fs-11">{r.id}</div>
                      <span className={`badge ${r.brokerPartner === 'NGX_CHAPEL_HILL' ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-primary-subtle text-primary border border-primary-subtle'} fs-10 mt-1`}>
                        {r.brokerPartner === 'NGX_CHAPEL_HILL' ? 'NGX' : 'US'}
                      </span>
                    </td>
                    <td data-label="Client">
                      <div className="fw-semibold text-dark">{r.customerName}</div>
                      <div className="text-muted fs-11">{r.customerId}</div>
                    </td>
                    <td data-label="Shares" className="font-sans fw-semibold">{fmtNum(r.ourQty)}</td>
                    <td data-label="Broker shares" className="font-sans fw-semibold">{fmtNum(r.brokerQty)}</td>
                    <td data-label="Share gap">
                      {r.qtyGap !== 0 ? (
                        <span className="badge bg-danger text-white font-sans fw-bold">
                          {r.qtyGap > 0 ? `+${fmtNum(r.qtyGap)}` : fmtNum(r.qtyGap)} shs
                        </span>
                      ) : (
                        <span className="badge bg-success-subtle text-success border border-success-subtle font-sans">
                          0.00
                        </span>
                      )}
                    </td>
                    <td data-label="Cash gap">
                      {r.cashGap !== 0 ? (
                        <span className="badge bg-danger text-white font-sans fw-bold">
                          {fmtMoney(r.cashGap, currency)}
                        </span>
                      ) : (
                        <span className="badge bg-success-subtle text-success border border-success-subtle font-sans">
                          0.00
                        </span>
                      )}
                    </td>
                    <td data-label="Owner / age">
                      <div className="fw-semibold text-dark fs-12">{r.owner}</div>
                      <div className="text-muted fs-11">
                        Age: {r.ageDays} {r.ageDays === 1 ? 'day' : 'days'}
                      </div>
                    </td>
                    <td data-label="Status">
                      {r.status === 'RESOLVED' && (
                        <div>
                          <span className="badge bg-success text-white">RESOLVED</span>
                          {r.resolutionNote && (
                            <div className="text-muted fs-11 mt-1">{r.resolutionNote}</div>
                          )}
                        </div>
                      )}
                      {r.status === 'INVESTIGATING' && (
                        <div>
                          <span className="badge bg-warning text-dark">INVESTIGATING</span>
                          {r.resolutionNote && (
                            <div className="text-muted fs-11 mt-1">{r.resolutionNote}</div>
                          )}
                        </div>
                      )}
                      {r.status === 'NEW' && <span className="badge bg-danger text-white">NEW</span>}
                      {r.status === 'CORRECTION_REQUESTED' && (
                        <span className="badge bg-primary text-white">CORRECTION PENDING</span>
                      )}
                    </td>
                    <td data-label="Action" className="pe-4 text-end">
                      {hasDiscrepancy ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary py-1 px-3 fs-12"
                          onClick={() => handleOpenCorrection(r)}
                        >
                          Request Correction
                        </button>
                      ) : (
                        <span className="text-muted fs-11">
                          <i className="ti ti-circle-check text-success me-1" /> Zero Variance
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredRecon.length === 0 && (
                <tr>
                  <td colSpan={9} className="text-center py-5 text-muted">
                    No reconciliation items match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dual Approver Correction Modal */}
      {correctionModal.isOpen && correctionModal.row && (
        <Modal
          title={`Dual-Control Reconciliation Correction: ${correctionModal.row.ticker}`}
          open={true}
          onClose={() => setCorrectionModal({ isOpen: false, row: null, reason: '', secondApprover: '' })}
        >
          <form onSubmit={handleSubmitCorrection} className="p-2">
            <div className="alert alert-warning fs-12 mb-3">
              <strong>Regulatory Rule:</strong> Broker partner custodial records always take precedence over internal subledgers. Staff submit adjustment requests with mandatory dual approval.
            </div>
            <div className="bg-light p-3 rounded mb-3 fs-12">
              <div className="row g-2">
                <div className="col-6">
                  <strong>Internal Record:</strong> {fmtNum(correctionModal.row.ourQty)} shares
                </div>
                <div className="col-6">
                  <strong>Broker Record:</strong> {fmtNum(correctionModal.row.brokerQty)} shares
                </div>
                <div className="col-12 mt-2">
                  <span className="text-danger fw-bold">Discrepancy: {fmtNum(correctionModal.row.qtyGap)} shares</span>
                </div>
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label fs-12 text-uppercase text-muted fw-bold">Resolution Rationale *</label>
              <textarea
                className="form-control form-control-sm"
                rows={3}
                value={correctionModal.reason}
                onChange={(e) => setCorrectionModal({ ...correctionModal, reason: e.target.value })}
                required
              />
            </div>
            <div className="mb-3">
              <label className="form-label fs-12 text-uppercase text-muted fw-bold">Second Approver (Finance / Ops Lead) *</label>
              <input
                type="email"
                className="form-control form-control-sm"
                value={correctionModal.secondApprover}
                onChange={(e) => setCorrectionModal({ ...correctionModal, secondApprover: e.target.value })}
                required
              />
            </div>
            <div className="d-flex justify-content-end gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setCorrectionModal({ isOpen: false, row: null, reason: '', secondApprover: '' })}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-sm btn-primary">
                Approve &amp; Reconcile Ledger
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
