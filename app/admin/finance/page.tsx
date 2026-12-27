'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { fmtMoney, fmtNum } from '@/lib/format';
import { useToast } from '@/components/Toast';
import { InternalNotesDrawer } from '@/components/admin/InternalNotesDrawer';
import { ProfitAnalyticsView } from '@/components/admin/finance/ProfitAnalyticsView';

interface BankAccountBalance {
  id: string;
  institution: string;
  accountNumber: string;
  currency: 'NGN' | 'USD' | 'GBP' | 'EUR';
  balance: number;
  type: 'SEGREGATED_CUSTOMER_FLOAT' | 'OPERATIONAL_CAPITAL' | 'PREFUNDED_PROVIDER_BUFFER';
  runwayDays?: number;
}

const SAMPLE_TREASURY_ACCOUNTS: BankAccountBalance[] = [
  { id: 'ACC-01', institution: 'Access Bank Plc (Segregated Trust)', accountNumber: '0192847192', currency: 'NGN', balance: 4210500000, type: 'SEGREGATED_CUSTOMER_FLOAT' },
  { id: 'ACC-02', institution: 'First City Monument Bank (Operational)', accountNumber: '1109283741', currency: 'NGN', balance: 840000000, type: 'OPERATIONAL_CAPITAL' },
  { id: 'ACC-03', institution: 'Anchor Banking / JP Morgan (USD Client Float)', accountNumber: '882019482', currency: 'USD', balance: 5410200, type: 'SEGREGATED_CUSTOMER_FLOAT' },
  { id: 'ACC-04', institution: 'Fincra NGN Payout Float (NIP Outbound)', accountNumber: 'FIN-FLOAT-NGN', currency: 'NGN', balance: 950000000, type: 'PREFUNDED_PROVIDER_BUFFER', runwayDays: 8.5 },
  { id: 'ACC-05', institution: 'DriveWealth LLC (Omnibus US Brokerage Clearing)', accountNumber: 'DW-CLEARING-USD', currency: 'USD', balance: 1820400, type: 'PREFUNDED_PROVIDER_BUFFER', runwayDays: 14.1 },
  { id: 'ACC-06', institution: 'Quidax Custody Omnibus (Zero-Gas Crypto Pool)', accountNumber: 'QDX-TREASURY-01', currency: 'USD', balance: 2450000, type: 'PREFUNDED_PROVIDER_BUFFER', runwayDays: 28.0 },
];

export default function FinanceTreasuryPage() {
  const { toast } = useToast();
  const isMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
  const [accounts, setAccounts] = useState<BankAccountBalance[]>(isMock ? SAMPLE_TREASURY_ACCOUNTS : []);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'balances' | 'sweeps' | 'close_checklist' | 'profit_analytics'>('balances');

  const loadTreasury = useCallback(() => {
    setLoadingAccounts(true);
    setFetchError(null);
    let firstErr: string | null = null;
    const capture = (err: any) => {
      if (!firstErr) firstErr = err?.payload?.error || err?.message || 'Could not load treasury accounts';
      return null;
    };
    Promise.all([
      api.get('/admin/sweeps/accounts').catch(capture),
    ])
      .then(([accRes]) => {
        const remote = listOf<any>(accRes, 'accounts', 'items');
        if (remote.length > 0) {
          setAccounts(
            remote.map((a: any) => ({
              id: String(a.id),
              institution: a.label || a.provider_name || 'Custody account',
              accountNumber: a.address_or_vault_reference || a.provider_account_reference || a.provider_account_ref || '—',
              currency: (String(a.asset_symbol || a.currency || 'USD').toUpperCase() as any),
              balance: Number(a.current_balance ?? a.balance ?? 0),
              type: (a.custody_type === 'cold' ? 'SEGREGATED_CUSTOMER_FLOAT' : 'PREFUNDED_PROVIDER_BUFFER') as BankAccountBalance['type'],
            }))
          );
        } else if (isMock) {
          setAccounts(SAMPLE_TREASURY_ACCOUNTS);
        } else {
          setAccounts([]);
          if (firstErr) setFetchError(firstErr);
        }
      })
      .finally(() => setLoadingAccounts(false));
  }, [isMock]);

  useEffect(() => {
    loadTreasury();
  }, [loadTreasury]);

  // Operational Action Modal
  const [actionModal, setActionModal] = useState<{
    isOpen: boolean;
    type: 'topup' | 'sweep' | 'gl_adjust';
    account: BankAccountBalance | null;
  }>({ isOpen: false, type: 'topup', account: null });

  // Form states
  const [topupAmount, setTopupAmount] = useState('50000000');
  const [sourceAccount, setSourceAccount] = useState('First City Monument Bank (Operational)');
  const [sweepDestination, setSweepDestination] = useState('Access Bank Plc (Segregated Trust)');
  const [glReason, setGlReason] = useState('Reconciliation of micro-interest accrual');
  const [adjustments, setAdjustments] = useState<Record<string, string>>({});

  // Month-end close checklist states
  const [checklist, setChecklist] = useState([
    { id: 'chk-1', label: '1. Reconcile all bank statement balances against internal GL ledgers', done: true, by: 'Emeka Eze' },
    { id: 'chk-2', label: '2. Sweep accumulated corridor FX spread revenue to primary revenue account', done: true, by: 'Emeka Eze' },
    { id: 'chk-3', label: '3. Reconcile broker omnibus stock holdings against DTC depository statements', done: true, by: 'Aliko Adeleke' },
    { id: 'chk-4', label: '4. Book overnight treasury float interest and accrue partner commissions', done: false, by: 'Pending' },
    { id: 'chk-5', label: '5. Lock and cryptographically archive month-end general ledger pack', done: false, by: 'Pending' },
  ]);

  // Notes drawer
  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);

  const handleOpenAction = (acc: BankAccountBalance, type: 'topup' | 'sweep' | 'gl_adjust') => {
    setActionModal({ isOpen: true, type, account: acc });
    const other = accounts.find(a => a.currency === acc.currency && a.id !== acc.id);
    setSourceAccount(other?.institution || '');
    setSweepDestination(other?.institution || '');
    setTopupAmount('');
    setGlReason(adjustments[acc.id] || '');
  };

  const handleExecuteModalAction = () => {
    if (!actionModal.account) return;
    const acc = actionModal.account;
    if (actionModal.type === 'gl_adjust') {
      if (!glReason.trim()) return;
      setAdjustments(prev => ({ ...prev, [acc.id]: glReason.trim() }));
      toast('success', 'Draft saved for this session.');
    } else {
      const topup = actionModal.type === 'topup';
      const other = accounts.find(a => a.institution === (topup ? sourceAccount : sweepDestination));
      const amount = Number(topupAmount);
      if (!other || other.id === acc.id || other.currency !== acc.currency ||
          !/^\d+(\.\d{1,2})?$/.test(topupAmount) || amount <= 0 || amount > (topup ? other : acc).balance) {
        toast('error', 'Enter a valid amount within the available balance.');
        return;
      }
      const delta = topup ? amount : -amount;
      setAccounts(prev => prev.map(a => ({
        ...a, balance: a.balance + (a.id === acc.id ? delta : a.id === other.id ? -delta : 0),
      })));
      toast('success', `Simulated ${fmtMoney(amount, acc.currency)} transfer.`);
    }
    setActionModal({ isOpen: false, type: 'topup', account: null });
  };

  const toggleChecklistItem = (id: string) => {
    setChecklist((prev) =>
      prev.map((c) => (c.id === id ? { ...c, done: !c.done, by: !c.done ? 'Aliko Adeleke' : 'Pending' } : c))
    );
  };

  return (
    <div className="desk">
      {/* Title */}
      <div className="d-flex align-items-center justify-content-between mb-4 flex-wrap gap-2">
        <div>
          <h1 className="page-main-title">Treasury simulator</h1>
        </div>

        <div className="d-flex align-items-center gap-2">
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={loadingAccounts} onClick={loadTreasury}>
            {loadingAccounts ? 'Loading...' : 'Refresh'}
          </button>
          <Link href="/admin/pricing" className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1">
            <i className="ti ti-arrows-exchange" /> Exchange rates
          </Link>
          <Link href="/admin/approvals" className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1">
            <i className="ti ti-checklist" /> Approvals
          </Link>
        </div>
      </div>

      {fetchError && !isMock && (
        <div className="customers-error mb-3" role="alert">
          <span>{fetchError}</span>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={loadTreasury}>Retry</button>
        </div>
      )}
      <dl className="desk-summary treasury-summary">
        {['NGN', 'USD'].map(currency => (
          <div key={currency}><dt>{currency} balance</dt><dd>{fmtMoney(accounts.reduce((sum, a) => a.currency === currency ? sum + a.balance : sum, 0), currency)}</dd></div>
        ))}
        <div><dt>Month-end signoffs</dt><dd>{checklist.filter(c => c.done).length} / {checklist.length}</dd></div>
      </dl>

      {/* Tabs */}
      <div className="card border-0 shadow-sm rounded-3 mb-4">
        <div className="card-header bg-white border-bottom p-0">
          <ul className="nav nav-tabs nav-tabs-custom border-0 px-3">
            <li className="nav-item">
              <button
                className={`nav-link py-3 fs-13 fw-semibold ${activeTab === 'balances' ? 'active text-primary' : 'text-muted'}`}
                onClick={() => setActiveTab('balances')}
              >
                Accounts
              </button>
            </li>
            <li className="nav-item">
              <button
                className={`nav-link py-3 fs-13 fw-semibold ${activeTab === 'profit_analytics' ? 'active text-primary' : 'text-muted'}`}
                onClick={() => setActiveTab('profit_analytics')}
              >
                Margins
              </button>
            </li>
            <li className="nav-item">
              <button
                className={`nav-link py-3 fs-13 fw-semibold ${activeTab === 'close_checklist' ? 'active text-primary' : 'text-muted'}`}
                onClick={() => setActiveTab('close_checklist')}
              >
                Month-end close
              </button>
            </li>
          </ul>
        </div>

        <div className="card-body p-4">
          {activeTab === 'balances' && (
            <div className="table-responsive">
              <table className="table stack-table table-hover align-middle mb-0 fs-13">
                <thead className="table-light fs-12 text-muted">
                  <tr>
                    <th>Account</th>
                    <th>Type</th>
                    <th>Currency</th>
                    <th>Balance</th>
                    <th>Runway</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((acc) => (
                    <tr key={acc.id}>
                      <td data-label="Account">
                        <div className="fw-bold text-dark">{acc.institution}</div>
                        <small className="text-muted font-monospace">{acc.accountNumber}</small>
                      </td>

                      <td data-label="Type">
                        <span>{acc.type.toLowerCase().replaceAll('_', ' ')}</span>
                      </td>

                      <td data-label="Currency">
                        <span className="badge bg-light text-dark border font-monospace">{acc.currency}</span>
                      </td>

                      <td data-label="Balance" className="fw-bold font-monospace">
                        {fmtMoney(acc.balance, acc.currency)}
                      </td>

                      <td data-label="Runway">
                        {acc.runwayDays != null ? (
                          <span
                            className={`badge font-monospace fs-11 ${
                              acc.runwayDays < 7 ? 'bg-danger text-white' : 'bg-success-subtle text-success'
                            }`}
                          >
                            {acc.runwayDays} days
                          </span>
                        ) : (
                          <span className="text-muted fs-11">Not applicable</span>
                        )}
                      </td>

                      <td data-label="Actions" className="text-end">
                        <div className="btn-group btn-group-sm">
                          {acc.type === 'PREFUNDED_PROVIDER_BUFFER' ? (
                            <button
                              type="button"
                              className="btn btn-outline-primary"
                              title="Initiate wire top-up order"
                              onClick={() => handleOpenAction(acc, 'topup')}
                            >
                              Top-Up Wire
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              title="Sweep excess liquidity"
                              onClick={() => handleOpenAction(acc, 'sweep')}
                            >
                              Sweep
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            title="Post GL balancing adjustment"
                            onClick={() => handleOpenAction(acc, 'gl_adjust')}
                          >
                            <i className="ti ti-adjustments" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            title="Notes"
                            onClick={() => setNotesTarget({ id: acc.id, title: acc.institution })}
                          >
                            <i className="ti ti-notes" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'profit_analytics' && (
            <ProfitAnalyticsView />
          )}

          {activeTab === 'close_checklist' && (
            <div className="d-flex flex-column gap-3">
              <div className="alert alert-secondary py-2 px-3 fs-13 mb-2 rounded border-0 bg-light">
                <strong>Month-end:</strong> Reconcile and sweep before closing.
              </div>

              {checklist.map((item) => (
                <div
                  key={item.id}
                  className={`p-3 rounded-3 border d-flex align-items-center justify-content-between ${
                    item.done ? 'bg-light' : 'bg-white'
                  }`}
                >
                  <div className="d-flex align-items-center gap-3">
                    <input
                      type="checkbox"
                      className="form-check-input fs-16 m-0 cursor-pointer"
                      checked={item.done}
                      onChange={() => toggleChecklistItem(item.id)}
                    />
                    <div>
                      <span className={`fs-14 fw-medium ${item.done ? 'text-decoration-line-through text-muted' : 'text-dark'}`}>
                        {item.label}
                      </span>
                      <div className="fs-12 text-muted">Signed off by: {item.by}</div>
                    </div>
                  </div>

                  <span className={`badge ${item.done ? 'bg-success' : 'bg-secondary'}`}>
                    {item.done ? 'COMPLETED' : 'INCOMPLETE'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Operational Finance Action Modal */}
      {actionModal.isOpen && actionModal.account && (
        <div
          className="modal fade show d-block"
          tabIndex={-1}
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.7)', backdropFilter: 'blur(3px)', zIndex: 1060 }}
          onClick={() => setActionModal({ isOpen: false, type: 'topup', account: null })}
        >
          <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content shadow-lg border-0 rounded-3">
              <div className="modal-header bg-light py-3 px-4 border-bottom">
                <h5 className="modal-title fw-bold fs-16 text-dark m-0">
                  {actionModal.type === 'topup' && 'Initiate Provider Buffer Top-Up'}
                  {actionModal.type === 'sweep' && 'Execute Liquidity Sweep'}
                  {actionModal.type === 'gl_adjust' && 'Post GL Balancing Adjustment'}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setActionModal({ isOpen: false, type: 'topup', account: null })}
                />
              </div>

              <div className="modal-body p-4 fs-13">
                <div className="mb-3 p-2 bg-light rounded d-flex justify-content-between align-items-center">
                  <div>
                    <strong className="text-dark">{actionModal.account.institution}</strong>
                    <div className="text-muted font-monospace fs-11">{actionModal.account.accountNumber}</div>
                  </div>
                  <span className="badge bg-secondary font-monospace">
                    {fmtMoney(actionModal.account.balance, actionModal.account.currency)}
                  </span>
                </div>

                {actionModal.type === 'topup' && (
                  <div>
                    <div className="mb-3">
                      <label className="form-label fs-12 fw-medium text-dark">Funding Source Account</label>
                      <select
                        className="form-select form-select-sm"
                        value={sourceAccount}
                        onChange={(e) => setSourceAccount(e.target.value)}
                      >
                        {accounts.filter(a => a.id !== actionModal.account?.id && a.currency === actionModal.account?.currency)
                          .map(a => <option key={a.id}>{a.institution}</option>)}
                      </select>
                    </div>
                    <div className="mb-3">
                      <label className="form-label fs-12 fw-medium text-dark">Top-Up Amount ({actionModal.account.currency})</label>
                      <input
                        type="number"
                        className="form-control form-control-sm font-monospace"
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {actionModal.type === 'sweep' && (
                  <div>
                    <label className="form-label">Amount ({actionModal.account.currency})
                      <input type="number" className="form-control" value={topupAmount} onChange={e => setTopupAmount(e.target.value)} />
                    </label>
                    <div className="mb-3">
                      <label className="form-label fs-12 fw-medium text-dark">Target Destination Account</label>
                      <select
                        className="form-select form-select-sm"
                        value={sweepDestination}
                        onChange={(e) => setSweepDestination(e.target.value)}
                      >
                        {accounts.filter(a => a.id !== actionModal.account?.id && a.currency === actionModal.account?.currency)
                          .map(a => <option key={a.id}>{a.institution}</option>)}
                      </select>
                    </div>
                  </div>
                )}

                {actionModal.type === 'gl_adjust' && (
                  <div>
                    <div className="mb-3">
                      <label className="form-label fs-12 fw-medium text-dark">Adjustment Rationale</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={glReason}
                        onChange={(e) => setGlReason(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="modal-footer bg-light py-3 px-4 border-top d-flex justify-content-between">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setActionModal({ isOpen: false, type: 'topup', account: null })}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionModal.type === 'gl_adjust' ? !glReason.trim() : !topupAmount}
                  className="btn btn-sm btn-primary"
                  onClick={handleExecuteModalAction}
                >
                  {actionModal.type === 'gl_adjust' ? 'Save draft' : 'Simulate transfer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Internal Notes Drawer */}
      {notesTarget && (
        <InternalNotesDrawer
          isOpen={true}
          recordId={notesTarget.id}
          recordTitle={notesTarget.title}
          onClose={() => setNotesTarget(null)}
        />
      )}
    </div>
  );
}
