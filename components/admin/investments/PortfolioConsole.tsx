'use client';

import React, { useState, useMemo } from 'react';
import { fmtMoney, fmtNum } from '@/lib/format';
import { useToast } from '@/components/Toast';
import { Modal } from '@/components/ui';
import {
  BrokerPartnerId,
  INITIAL_PORTFOLIOS,
  CustomerPortfolio,
  CustomerHolding,
  ConsoleOrder,
  ConsoleDividendAction,
} from '@/lib/investmentConsoleData';

export function PortfolioConsole() {
  const { toast } = useToast();

  // Active Selected Broker
  const [activeBrokerId, setActiveBrokerId] = useState<BrokerPartnerId | 'ALL'>('ALL');


  // Portfolios dataset
  const [portfolios, setPortfolios] = useState<CustomerPortfolio[]>(INITIAL_PORTFOLIOS);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'RESTRICTED' | 'NEEDS_ATTENTION'>('ALL');

  React.useEffect(() => {
    const params = new URLSearchParams(location.search);
    const target = INITIAL_PORTFOLIOS.find(p => p.id === params.get('id'));
    if (target) {
      setActiveBrokerId(target.brokerPartner);
      setSelectedPortfolio(target);
    }
  }, []);

  // Selected portfolio for drawer / modal
  const [selectedPortfolio, setSelectedPortfolio] = useState<CustomerPortfolio | null>(null);

  // Filtered portfolios
  const filteredPortfolios = useMemo(() => {
    return portfolios.filter((p) => {
      const matchBroker = activeBrokerId === 'ALL' || p.brokerPartner === activeBrokerId;
      const matchSearch =
        p.customerName.toLowerCase().includes(search.toLowerCase()) ||
        p.customerId.toLowerCase().includes(search.toLowerCase()) ||
        p.brokerAccountRef.toLowerCase().includes(search.toLowerCase()) ||
        p.id.toLowerCase().includes(search.toLowerCase());
      const matchStatus =
        statusFilter === 'ALL'
          ? true
          : statusFilter === 'NEEDS_ATTENTION'
          ? p.needsAttention
          : p.status === statusFilter;
      return matchBroker && matchSearch && matchStatus;
    });
  }, [portfolios, activeBrokerId, search, statusFilter]);

  // Handle PII Reveal / Mask
  const handleToggleReveal = (id: string) => {
    setPortfolios((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          const nextState = !p.revealed;
          toast('info', nextState ? `Preview: ${p.id} revealed.` : `Customer PII masked for ${p.id}.`);
          return { ...p, revealed: nextState };
        }
        return p;
      })
    );
    if (selectedPortfolio && selectedPortfolio.id === id) {
      setSelectedPortfolio((prev) => (prev ? { ...prev, revealed: !prev.revealed } : null));
    }
  };

  return (
    <div>
      <div className="card border-0 shadow-sm">
        <div className="card-header bg-white py-3 border-0">
          <div className="portfolio-filters">
              <div className="input-group input-group-sm" style={{ minWidth: 0 }}>
                <span className="input-group-text bg-light border-end-0">
                  <i className="ti ti-search text-muted" />
                </span>
                <input
                  type="text"
                  className="form-control bg-light border-start-0"
                  placeholder="Customer, ID or account"
                  aria-label="Search portfolios"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <select className="form-select form-select-sm" aria-label="Broker" value={activeBrokerId}
                onChange={e => setActiveBrokerId(e.target.value as typeof activeBrokerId)}>
                <option value="ALL">All brokers</option>
                <option value="DRIVEWEALTH_US">DriveWealth</option>
                <option value="NGX_CHAPEL_HILL">Chapel Hill Denham</option>
              </select>
              <select className="form-select form-select-sm" aria-label="Portfolio status" value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}>
                <option value="ALL">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="RESTRICTED">Restricted</option>
                <option value="NEEDS_ATTENTION">Needs attention</option>
              </select>
          </div>
        </div>
        <div className="table-responsive">
          <table className="table stack-table table-hover align-middle mb-0 fs-13">
            <thead className="table-light text-muted text-uppercase fs-11">
              <tr>
                <th className="ps-4">Client</th>
                <th>Broker account</th>
                <th>Value</th>
                <th>Today</th>
                <th>Status</th>
                <th>Synced</th>
                <th className="pe-4 text-end">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredPortfolios.map((p) => {
                const currency = p.currency;
                return (
                  <tr
                    key={p.id}
                    className={p.needsAttention ? 'table-warning-subtle' : ''}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedPortfolio(p)}
                  >
                    <td data-label="Client" className="ps-4" onClick={(e) => e.stopPropagation()}>
                      <div className="d-flex align-items-center gap-2">
                        <span className="fw-bold text-dark">
                          {p.revealed ? p.customerName : p.maskedName}
                        </span>
                        <button
                          type="button"
                          className="btn btn-xs btn-outline-secondary py-0 px-1 border-0"
                          onClick={() => handleToggleReveal(p.id)}
                          title={p.revealed ? 'Hide name' : 'Reveal name'}
                        >
                          <i className={`ti ${p.revealed ? 'ti-eye-off' : 'ti-eye'} fs-12`} />
                        </button>
                      </div>
                      <div className="text-muted font-sans fs-11">{p.customerId} · {p.id}</div>
                      {p.needsAttention && (
                        <span className="badge bg-warning-subtle text-dark border border-warning-subtle fs-10 mt-1">
                          <i className="ti ti-alert-triangle me-1" /> Attention
                        </span>
                      )}
                    </td>
                    <td data-label="Broker account">
                      <span className="font-sans fw-bold text-dark">{p.brokerAccountRef}</span>
                      <div className="text-muted fs-11">{p.market} Market</div>
                    </td>
                    <td data-label="Value">
                      <div className="fw-bold text-dark">{fmtMoney(p.portfolioValue, currency)}</div>
                      <div className="text-muted fs-11">{p.holdings.length} securities</div>
                    </td>
                    <td data-label="Today">
                      <span className={`fw-bold ${p.changeTodayPct >= 0 ? 'text-success' : 'text-danger'}`}>
                        {p.changeTodayPct >= 0 ? `+${p.changeTodayPct}%` : `${p.changeTodayPct}%`}
                      </span>
                    </td>
                    <td data-label="Status">
                      {p.status === 'ACTIVE' && <span className="badge bg-success text-white">ACTIVE</span>}
                      {p.status === 'RESTRICTED' && <span className="badge bg-danger text-white">RESTRICTED</span>}
                      {p.status === 'CLOSED' && <span className="badge bg-secondary text-white">CLOSED</span>}
                    </td>
                    <td data-label="Synced" className="text-muted font-sans fs-11">{p.lastSynced}</td>
                    <td data-label="Action" className="pe-4 text-end" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary py-1 px-2 fs-12"
                        onClick={() => setSelectedPortfolio(p)}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredPortfolios.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-5 text-muted">
                    No matching portfolios.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* PORTFOLIO DETAIL MODAL / DRAWER                               */}
      {/* ------------------------------------------------------------- */}
      {selectedPortfolio && (
        <Modal
          title={`${selectedPortfolio.revealed ? selectedPortfolio.customerName : selectedPortfolio.maskedName} (${selectedPortfolio.id})`}
          open={true}
          width="840px"
          onClose={() => setSelectedPortfolio(null)}
          footer={
            <div className="d-flex align-items-center justify-content-between w-100">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => handleToggleReveal(selectedPortfolio.id)}
              >
                <i className={`ti ${selectedPortfolio.revealed ? 'ti-eye-off' : 'ti-eye'} me-1`} />
                {selectedPortfolio.revealed ? 'Hide name' : 'Reveal name'}
              </button>
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setSelectedPortfolio(null)}
                >
                  Close Drawer
                </button>
              </div>
            </div>
          }
        >
          <div className="p-2">
            {/* Header metadata */}
            <div className="card bg-light border-0 p-3 mb-3">
              <div className="row g-3">
                <div className="col-12 col-md-4">
                  <div className="text-muted fs-11 text-uppercase">Account Reference</div>
                  <div className="fw-bold fs-14 text-dark">{selectedPortfolio.brokerAccountRef}</div>
                  <div className="text-muted fs-12">{selectedPortfolio.brokerPartner}</div>
                </div>
                <div className="col-6 col-md-4">
                  <div className="text-muted fs-11 text-uppercase">Total Value</div>
                  <div className="fw-bold fs-16 text-success">
                    {fmtMoney(selectedPortfolio.portfolioValue, selectedPortfolio.currency)}
                  </div>
                  <div className="text-muted fs-11">Cash: {fmtMoney(selectedPortfolio.cashAtBroker, selectedPortfolio.currency)}</div>
                </div>
                <div className="col-6 col-md-4">
                  <div className="text-muted fs-11 text-uppercase">Buying Power</div>
                  <div className="fw-bold fs-16 text-primary">
                    {fmtMoney(selectedPortfolio.buyingPower, selectedPortfolio.currency)}
                  </div>
                  <div className="text-muted fs-11">Status: {selectedPortfolio.status}</div>
                </div>
              </div>
            </div>

            {/* Holdings breakdown table */}
            <h6 className="fw-bold fs-13 mb-2">Custody Holdings Roster</h6>
            <div className="table-responsive mb-4">
              <table className="table stack-table table-bordered table-sm align-middle fs-12 mb-0">
                <thead className="table-light text-muted">
                  <tr>
                    <th>Security</th>
                    <th>Shares Qty</th>
                    <th>Average Cost</th>
                    <th>Last Price</th>
                    <th>Value</th>
                    <th>Gain / Loss</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedPortfolio.holdings.map((h) => (
                    <tr key={h.id}>
                      <td data-label="Security">
                        <span className="fw-bold text-dark">{h.ticker}</span>
                        <div className="text-muted fs-11">{h.securityName}</div>
                      </td>
                      <td data-label="Shares Qty" className="font-sans fw-bold">{fmtNum(h.qty)}</td>
                      <td data-label="Average Cost" className="font-sans">{fmtMoney(h.averageCost, h.currency)}</td>
                      <td data-label="Last Price" className="font-sans">{fmtMoney(h.lastPrice, h.currency)}</td>
                      <td data-label="Value" className="font-sans fw-bold">{fmtMoney(h.value, h.currency)}</td>
                      <td data-label="Gain / Loss" className={`font-sans fw-bold ${h.gainLossPct >= 0 ? 'text-success' : 'text-danger'}`}>
                        {h.gainLossPct >= 0 ? `+${h.gainLossPct}%` : `${h.gainLossPct}%`}
                      </td>
                    </tr>
                  ))}
                  {selectedPortfolio.holdings.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-3 text-muted">
                        No active holdings in this custodial portfolio.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Compliance notes */}
            {selectedPortfolio.notes.length > 0 && (
              <div className="alert alert-secondary fs-12 mb-0">
                <strong>Compliance Notes:</strong>
                <ul className="mb-0 ps-3 mt-1">
                  {selectedPortfolio.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
