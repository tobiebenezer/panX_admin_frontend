'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PageHeader, Modal, StatusPill } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, inDateRange } from '@/lib/dateFilter';
import { fmtMoney, fmtNum } from '@/lib/format';
import { useToast } from '@/components/Toast';
import { api, listOf } from '@/lib/api';
import { INITIAL_SECURITIES, INITIAL_PORTFOLIOS, ConsoleOrder, BrokerPartnerId } from '@/lib/investmentConsoleData';

// Extract all orders from initial portfolios
const ALL_ORDERS: ConsoleOrder[] = INITIAL_PORTFOLIOS.flatMap((p) => p.orders);

export default function OrdersMonitorPage() {
  return <React.Suspense><OrderView /></React.Suspense>;
}

function OrderView() {
  const params = useSearchParams();
  return <OrderBook key={params.toString()} params={params} />;
}

function OrderBook({ params }: { params: Pick<URLSearchParams, 'get'> }) {
  const { toast } = useToast();
  const preview = process.env.NEXT_PUBLIC_API_MOCK === '1' || params.get('preview') === '1';
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [orders, setOrders] = useState<ConsoleOrder[]>(preview ? ALL_ORDERS : []);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'PARTIALLY_FILLED' | 'FAILED' | 'FILLED'>('ALL');
  const [staffFilter, setStaffFilter] = useState<'ALL' | 'STAFF_ONLY' | 'DIRECT_ONLY'>('ALL');
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);

  const loadOrders = useCallback(() => {
    if (preview) return;
    setLoadingOrders(true);
    setLoadError(false);
    api.get('/invest/orders').then(res => {
      setOrders(listOf(res, 'data', 'orders', 'items').map((o: any) => ({
        id: o.id, customerId: o.user_id, customerName: o.user_email || 'My account',
        brokerOrderRef: o.broker_order_reference || o.order_reference || '',
        brokerPartner: o.exchange === 'NGX' || o.currency_code === 'NGN' ? 'NGX_CHAPEL_HILL' : 'DRIVEWEALTH_US',
        ticker: o.security_symbol || o.symbol || o.security_id || '',
        side: String(o.side).toUpperCase(), qty: Number(o.quantity),
        price: Number(o.price ?? (Number(o.filled_quantity) ? o.average_fill_price : NaN)),
        filledQty: Number(o.filled_quantity), status: String(o.status).toUpperCase(),
        failureReason: o.rejection_reason,
        ageMinutes: Math.max(0, Math.floor((Date.now() - Date.parse(o.created_at)) / 60000)),
        walletDebitAmount: Number(o.funding_debit_amount), staffAssisted: false,
        timestamp: o.created_at, brokerConfirmedAt: o.updated_at,
      } as ConsoleOrder)));
    }).catch(() => setLoadError(true)).finally(() => setLoadingOrders(false));
  }, [preview]);

  useEffect(() => { loadOrders(); }, [loadOrders]);

  // Retry / Cancel Order Modal
  const [actionModal, setActionModal] = useState<{
    isOpen: boolean;
    order: ConsoleOrder | null;
    actionType: 'RETRY' | 'CANCEL';
    reason: string;
    secondApprover: string;
  }>({
    isOpen: false,
    order: null,
    actionType: 'RETRY',
    reason: '',
    secondApprover: '',
  });

  // Place Staff-Assisted Order Modal
  const [placeOrderModal, setPlaceOrderModal] = useState(false);
  const [newOrderCustomer, setNewOrderCustomer] = useState('Chioma Okonjo (CUST-US-102)');
  const [newOrderBroker, setNewOrderBroker] = useState<BrokerPartnerId>('DRIVEWEALTH_US');
  const [newOrderTicker, setNewOrderTicker] = useState('AAPL');
  const [newOrderSide, setNewOrderSide] = useState<'BUY' | 'SELL'>('BUY');
  const [newOrderQty, setNewOrderQty] = useState('10');
  const [newOrderPrice, setNewOrderPrice] = useState('232.45');
  const [newOrderChannel, setNewOrderChannel] = useState<'PHONE_VERIFIED' | 'SECURE_INBOX' | 'IN_PERSON_BRANCH'>('PHONE_VERIFIED');
  const [newOrderEvidence, setNewOrderEvidence] = useState('');
  const [newOrderApprover, setNewOrderApprover] = useState('');

  useEffect(() => {
    const status = params.get('status');
    if (status === 'FAILED' || status === 'PENDING') setStatusFilter(status);
    if (!preview) return;
    const id = params.get('holding');
    const account = INITIAL_PORTFOLIOS.find(p => p.status === 'ACTIVE' && p.holdings.some(h => h.id === id));
    const holding = account?.holdings.find(h => h.id === id);
    if (!account || !holding || !INITIAL_SECURITIES.some(s => s.ticker === holding.ticker && s.enabled)) return;
    setNewOrderCustomer(`${account.customerName} (${account.customerId})`);
    setNewOrderBroker(account.brokerPartner);
    setNewOrderTicker(holding.ticker);
    setNewOrderPrice(String(holding.lastPrice));
    setNewOrderSide(params.get('side') === 'Sell' ? 'SELL' : 'BUY');
    setPlaceOrderModal(true);
  }, [preview, params]);

  const filteredOrders = useMemo(() => {
    return orders.filter((ord) => {
      const matchSearch =
        ord.customerName.toLowerCase().includes(search.toLowerCase()) ||
        ord.customerId.toLowerCase().includes(search.toLowerCase()) ||
        ord.brokerOrderRef.toLowerCase().includes(search.toLowerCase()) ||
        ord.ticker.toLowerCase().includes(search.toLowerCase()) ||
        ord.id.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'ALL' || ord.status === statusFilter;
      const matchStaff =
        staffFilter === 'ALL' ||
        (staffFilter === 'STAFF_ONLY' ? ord.staffAssisted : !ord.staffAssisted);
      return matchSearch && matchStatus && matchStaff && inDateRange(ord.timestamp, dateRange);
    });
  }, [orders, search, statusFilter, staffFilter, dateRange]);

  const handleOpenAction = (order: ConsoleOrder, actionType: 'RETRY' | 'CANCEL') => {
    setActionModal({
      isOpen: true,
      order,
      actionType,
      reason: '',
      secondApprover: '',
    });
  };

  const handleExecuteAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal.order) return;
    const { order, actionType, secondApprover, reason } = actionModal;

    if (saving || !reason.trim() || !secondApprover.trim()) return;
    setSaving(true);
    try {
      if (!preview) {
        const action = actionType === 'CANCEL' ? 'cancel' : 'replay';
        await api.post(`/invest/orders/${encodeURIComponent(order.id)}/${action}`, { reason });
        toast('success', 'Order request submitted.');
        setActionModal(prev => ({ ...prev, isOpen: false }));
        loadOrders();
        return;
      }
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id === order.id) {
            if (actionType === 'RETRY') {
              return {
                ...o,
                status: 'PENDING',
                failureReason: undefined,
                nextStep: 'Order re-routed to broker STP gateway',
              };
            } else {
              return {
                ...o,
                status: 'CANCELLED',
                failureReason: `Cancelled by staff (${reason})`,
              };
            }
          }
          return o;
        })
      );

      toast(
        'success',
        `Simulation: order ${order.id} ${actionType === 'RETRY' ? 'retried' : 'cancelled'} with Dual Approver (${secondApprover}).`
      );
      setActionModal({ isOpen: false, order: null, actionType: 'RETRY', reason: '', secondApprover: '' });
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Action failed on order');
    } finally { setSaving(false); }
  };

  const handleCreateStaffOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) return;
    const qty = Number(newOrderQty);
    const price = Number(newOrderPrice);
    const client = INITIAL_PORTFOLIOS.find(p => newOrderCustomer.includes(p.customerId));
    const symbol = newOrderTicker.trim().toUpperCase();
    if (!client || client.status !== 'ACTIVE' || client.brokerPartner !== newOrderBroker ||
      !INITIAL_SECURITIES.some(s => s.enabled && s.market === client.market && s.ticker === symbol))
      return toast('error', 'Choose a tradable asset and matching broker for this client.');
    if (qty <= 0 || price <= 0 || !Number.isFinite(qty * price)) return toast('error', 'Enter a positive quantity and price.');
    if (newOrderSide === 'SELL' && qty > (client.holdings.find(h => h.ticker === symbol)?.qty ?? 0))
      return toast('error', 'Quantity exceeds this holding.');

    const createdOrder: ConsoleOrder = {
      id: `SIM-${Date.now()}`,
      customerId: client.customerId,
      customerName: newOrderCustomer.split('(')[0].trim(),
      brokerOrderRef: `${newOrderBroker === 'NGX_CHAPEL_HILL' ? 'NGX-CHD' : 'DW-ORD'}-${Math.floor(1000 + Math.random() * 9000)}`,
      brokerPartner: newOrderBroker,
      ticker: symbol,
      side: newOrderSide,
      qty,
      price,
      filledQty: 0,
      status: 'PENDING',
      ageMinutes: 1,
      walletDebitAmount: newOrderSide === 'BUY' ? qty * price : 0,
      staffAssisted: true,
      staffAssistedDetails: {
        staffName: 'Aliko Adeleke (Superadmin)',
        channel: newOrderChannel,
        instructionTime: new Date().toISOString(),
        evidenceRef: newOrderEvidence,
        secondApprover: newOrderApprover,
      },
      timestamp: 'Just now',
      brokerConfirmedAt: 'Pending gateway ack',
    };

    setStatusFilter('ALL');
    setSearch('');
    setStaffFilter('ALL');
    setOrders([createdOrder, ...orders]);
    toast('success', `Simulated order ${createdOrder.id} added.`);
    setPlaceOrderModal(false);
  };

  return (
    <div>
      <PageHeader
        title={preview ? 'Order simulator' : 'My orders'}
        actions={preview ? <>
          {process.env.NEXT_PUBLIC_API_MOCK !== '1' && <Link href="/admin/investments/orders" className="btn btn-light">My orders</Link>}
          <button type="button" className="btn btn-primary" onClick={() => setPlaceOrderModal(true)}>Simulate order</button>
        </> : <Link className="btn btn-light" href="/admin/investments/orders?preview=1">Order simulator</Link>}
      />
      {loadError && <p role="alert">Orders unavailable. <button className="btn btn-link" onClick={loadOrders}>Retry</button></p>}
      {/* Filter and Search Bar */}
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
                  placeholder="Order, client or ticker"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="col-6 col-md-3">
              <select
                className="form-select form-select-sm"
                aria-label="Order status" value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
              >
                <option value="ALL">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="PARTIALLY_FILLED">Partially filled</option>
                <option value="FAILED">Failed</option>
                <option value="FILLED">Filled</option>
              </select>
            </div>
            <div className="col-6 col-md-3">
              <select
                className="form-select form-select-sm"
                aria-label="Order channel" value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value as any)}
              >
                <option value="ALL">All channels</option>
                <option value="STAFF_ONLY">Staff orders</option>
                <option value="DIRECT_ONLY">Client orders</option>
              </select>
            </div>
            <div className="col-12 col-md-auto mt-2">
              <DateRangeFilter value={dateRange} onChange={setDateRange} ariaLabel="Filter orders by date" />
            </div>
            <div className="col-12 col-md-2 text-end">
              <span className="badge bg-light text-muted border px-3 py-2">
                {filteredOrders.length} orders
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Master Orders Table (Single Responsibility) */}
      <div className="card border-0 shadow-sm">
        <div className="table-responsive">
          <table className="table stack-table table-hover align-middle mb-0 fs-13">
            <thead className="table-light text-muted text-uppercase fs-11">
              <tr>
                <th className="ps-4">Order</th>
                <th>Customer</th>
                <th>Asset</th>
                <th>Quantity</th>
                <th>Price / total</th>
                <th>Age</th>
                <th>Status</th>
                <th className="pe-4 text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((ord) => {
                const currency = ord.brokerPartner === 'NGX_CHAPEL_HILL' ? 'NGN' : 'USD';
                return (
                  <tr key={ord.id} className={ord.status === 'FAILED' ? 'table-danger-subtle' : ''}>
                    <td data-label="Order" className="ps-4">
                      <div className="fw-bold font-sans text-dark">{ord.id}</div>
                      <div className="text-muted font-sans fs-11">{ord.brokerOrderRef}</div>
                      {ord.staffAssisted && (
                        <span className="badge bg-warning-subtle text-dark border border-warning-subtle fs-10 mt-1">
                          <i className="ti ti-headset me-1" /> Staff Assisted
                        </span>
                      )}
                    </td>
                    <td data-label="Customer">
                      <div className="fw-semibold text-dark">{ord.customerName}</div>
                      <div className="text-muted fs-11">{ord.customerId}</div>
                    </td>
                    <td data-label="Asset">
                      <div>
                        <span className="fw-bold text-dark me-1">{ord.ticker}</span>
                        <span className={`badge ${ord.brokerPartner === 'NGX_CHAPEL_HILL' ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-primary-subtle text-primary border border-primary-subtle'} fs-10`}>
                          {ord.brokerPartner === 'NGX_CHAPEL_HILL' ? 'NGX' : 'US'}
                        </span>
                      </div>
                      <div className="text-muted fs-11">{ord.timestamp}</div>
                    </td>
                    <td data-label="Quantity">
                      <span className={`badge ${ord.side === 'BUY' ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-danger-subtle text-danger border border-danger-subtle'} fw-bold me-2`}>
                        {ord.side}
                      </span>
                      <span className="font-sans fw-bold">{fmtNum(ord.qty)}</span>
                      <div className="text-muted fs-11">Filled: {fmtNum(ord.filledQty)}</div>
                    </td>
                    <td data-label="Price / total">
                      <div className="fw-bold text-dark">{Number.isFinite(ord.price) ? fmtMoney(ord.price, currency) : 'Market'}</div>
                      <div className="text-muted fs-11">{Number.isFinite(ord.price) && fmtMoney(ord.qty * ord.price, currency)}</div>
                    </td>
                    <td data-label="Age">
                      <span className={`badge ${ord.ageMinutes > 30 ? 'bg-warning-subtle text-dark border border-warning-subtle' : 'bg-light text-muted border'} font-sans`}>
                        {ord.ageMinutes}m ago
                      </span>
                    </td>
                    <td data-label="Status">
                      <StatusPill status={ord.status.toLowerCase()} />
                      {ord.failureReason && <details><summary>Reason</summary>{ord.failureReason}</details>}
                    </td>
                    <td data-label="Actions" className="pe-4 text-end">
                      {ord.status === 'FAILED' && (
                        <div className="d-flex justify-content-end gap-1">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary py-1 px-2 fs-12"
                            onClick={() => handleOpenAction(ord, 'RETRY')}
                          >
                            Retry
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger py-1 px-2 fs-12"
                            onClick={() => handleOpenAction(ord, 'CANCEL')}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                      {ord.status === 'PENDING' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary py-1 px-2 fs-12"
                          onClick={() => handleOpenAction(ord, 'CANCEL')}
                        >
                          Cancel order
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-5 text-muted">
                    {loadingOrders ? 'Loading…' : loadError ? 'Unavailable' : 'No matching orders.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dual Approver Action Modal */}
      {actionModal.isOpen && actionModal.order && (
        <Modal
          title={`Order Action: ${actionModal.actionType} ${actionModal.order.id}`}
          open={true}
          onClose={() => setActionModal({ isOpen: false, order: null, actionType: 'RETRY', reason: '', secondApprover: '' })}
        >
          <form onSubmit={handleExecuteAction} className="p-2">
            <div className="alert alert-info fs-12 mb-3">
              {preview ? 'Simulation only. No funds move.' : 'This affects balances and custody records. Verify approval before continuing.'}
            </div>
            <div className="mb-3">
              <label className="form-label fs-12 text-uppercase text-muted fw-bold">Order Details</label>
              <div className="bg-light p-2 rounded fs-12">
                <div><strong>Ref:</strong> {actionModal.order.brokerOrderRef}</div>
                <div><strong>Customer:</strong> {actionModal.order.customerName}</div>
                <div><strong>Trade:</strong> {actionModal.order.side} {actionModal.order.qty} {actionModal.order.ticker}</div>
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label fs-12 text-uppercase text-muted fw-bold">Operational Justification *</label>
              <textarea
                className="form-control form-control-sm"
                rows={3}
                value={actionModal.reason}
                onChange={(e) => setActionModal({ ...actionModal, reason: e.target.value })}
                required
              />
            </div>
            <div className="mb-3">
              <label className="form-label fs-12 text-uppercase text-muted fw-bold">Designated Second Approver *</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={actionModal.secondApprover}
                onChange={(e) => setActionModal({ ...actionModal, secondApprover: e.target.value })}
                required
              />
            </div>
            <div className="d-flex justify-content-end gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setActionModal({ isOpen: false, order: null, actionType: 'RETRY', reason: '', secondApprover: '' })}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving} className={`btn btn-sm ${actionModal.actionType === 'RETRY' ? 'btn-primary' : 'btn-danger'}`}
              >
                {preview ? 'Simulate' : 'Confirm'} {actionModal.actionType.toLowerCase()}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Place Staff Assisted Order Modal */}
      {placeOrderModal && (
        <Modal
          title="Simulate order"
          open={true}
          onClose={() => setPlaceOrderModal(false)}
        >
          <form onSubmit={handleCreateStaffOrder} className="p-2">
            <div className="alert alert-warning fs-12 mb-3">
              No funds move. Staff orders require a recorded client instruction.
            </div>
            <div className="mb-3">
              <label className="form-label fs-12 text-uppercase text-muted fw-bold">Customer Account *</label>
              <select
                className="form-select form-select-sm"
                value={newOrderCustomer}
                  onChange={e => {
                    const client = INITIAL_PORTFOLIOS.find(p => e.target.value.includes(p.customerId));
                    if (!client) return;
                    setNewOrderCustomer(e.target.value);
                    setNewOrderBroker(client.brokerPartner);
                    setNewOrderTicker(client.holdings[0]?.ticker ?? '');
                    setNewOrderPrice(String(client.holdings[0]?.lastPrice ?? ''));
                  }}
              >
                {INITIAL_PORTFOLIOS.filter(p => p.status === 'ACTIVE').map(p => (
                  <option key={p.id} value={`${p.customerName} (${p.customerId})`}>{p.customerName} ({p.currency})</option>
                ))}
              </select>
            </div>
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="form-label fs-12 text-uppercase text-muted fw-bold">Broker</label>
                <select
                  className="form-select form-select-sm"
                  value={newOrderBroker}
                  disabled
                  onChange={(e) => setNewOrderBroker(e.target.value as any)}
                >
                  <option value="DRIVEWEALTH_US">DriveWealth LLC (US)</option>
                  <option value="NGX_CHAPEL_HILL">Chapel Hill Denham (NGX)</option>
                </select>
              </div>
              <div className="col-6">
                <label className="form-label fs-12 text-uppercase text-muted fw-bold">Ticker Symbol *</label>
                <select
                  className="form-control form-control-sm"
                  aria-label="Ticker" value={newOrderTicker}
                  onChange={e => {
                    setNewOrderTicker(e.target.value);
                    setNewOrderPrice(String(INITIAL_SECURITIES.find(s => s.ticker === e.target.value)?.lastPrice ?? ''));
                  }}
                  required
                >
                  {INITIAL_SECURITIES.filter(s => s.enabled && s.market === (newOrderBroker === 'NGX_CHAPEL_HILL' ? 'NGX' : 'US'))
                    .map(s => <option key={s.ticker}>{s.ticker}</option>)}
                </select>
              </div>
            </div>
            <div className="row g-2 mb-3">
              <div className="col-4">
                <label className="form-label fs-12 text-uppercase text-muted fw-bold">Side</label>
                <select
                  className="form-select form-select-sm"
                  aria-label="Side" value={newOrderSide}
                  onChange={(e) => setNewOrderSide(e.target.value as any)}
                >
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL</option>
                </select>
              </div>
              <div className="col-4">
                <label className="form-label fs-12 text-uppercase text-muted fw-bold">Quantity *</label>
                <input
                  type="number"
                  step="any"
                  className="form-control form-control-sm"
                  value={newOrderQty}
                  onChange={(e) => setNewOrderQty(e.target.value)}
                  required
                />
              </div>
              <div className="col-4">
                <label className="form-label fs-12 text-uppercase text-muted fw-bold">Limit Price *</label>
                <input
                  type="number"
                  step="any"
                  className="form-control form-control-sm"
                  value={newOrderPrice}
                  onChange={(e) => setNewOrderPrice(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="form-label fs-12 text-uppercase text-muted fw-bold">Instruction Channel *</label>
                <select
                  className="form-select form-select-sm"
                  value={newOrderChannel}
                  onChange={(e) => setNewOrderChannel(e.target.value as any)}
                >
                  <option value="PHONE_VERIFIED">Recorded Telephone (Verified)</option>
                  <option value="SECURE_INBOX">Secure In-App Message</option>
                  <option value="IN_PERSON_BRANCH">In-Person Branch Mandate</option>
                </select>
              </div>
              <div className="col-6">
                <label className="form-label fs-12 text-uppercase text-muted fw-bold">Evidence Reference *</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  value={newOrderEvidence}
                  onChange={(e) => setNewOrderEvidence(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label fs-12 text-uppercase text-muted fw-bold">Second Approver Email *</label>
              <input
                type="email"
                className="form-control form-control-sm"
                value={newOrderApprover}
                onChange={(e) => setNewOrderApprover(e.target.value)}
                required
              />
            </div>
            <div className="d-flex justify-content-end gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setPlaceOrderModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-sm btn-primary">
                Simulate {newOrderSide.toLowerCase()} · {fmtMoney(Number(newOrderQty) * Number(newOrderPrice), newOrderBroker === 'NGX_CHAPEL_HILL' ? 'NGN' : 'USD')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
