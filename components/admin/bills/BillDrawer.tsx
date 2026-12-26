'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { fmtDate, fmtMoney, statusLabel } from '@/lib/format';
import { StatusPill } from '@/components/ui';
import { useToast } from '@/components/Toast';
import { demo, Payment, Route } from './data';

function receipt(payment: Payment, route: Route) {
  const content = [
    demo ? 'Kobotap · Sample receipt' : 'Kobotap · Bill payment receipt',
    route.name,
    `${payment.currency} ${payment.amount}`,
    'Successful',
    `Account: ${payment.customer}`,
    `Payment: ${payment.id}`,
    `Provider: ${payment.provider}`,
    `Reference: ${payment.reference || 'Unavailable'}`,
    `Requested: ${new Date(payment.created).toISOString()}`,
  ].join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  link.download = `receipt-${payment.id}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function BillDrawer({
  route,
  payment: p,
  close,
  saved,
}: {
  route: Route;
  payment?: Payment;
  close: () => void;
  saved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState('investigating');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useToast();
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const matched =
    p &&
    (p.status === 'successful'
      ? p.hold === 'captured'
      : ['failed', 'reversed'].includes(p.status) && ['released', 'expired'].includes(p.hold));
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || reason.trim().length < 5) return;
    setSaving(true);
    setError('');
    try {
      const payload = p
        ? { outcome, status: p.status, reason: reason.trim() }
        : { enabled: !route.active, reason: reason.trim() };
      if (demo)
        sessionStorage.setItem(p ? `bill-review-${p.id}` : `bill-route-${route.id}`, JSON.stringify(payload));
      else
        await api.post(p ? `/admin/bill-payments/${p.id}/review` : `/admin/billers/${route.id}/status`, payload);
      toast('success', demo ? 'Simulation saved for this tab.' : p ? 'Review recorded.' : 'Sent for approval.');
      saved();
    } catch (err: any) {
      setError(
        err?.status === 409
          ? 'Record changed. Close and refresh.'
          : err?.payload?.error || 'Could not save. Try again.',
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="holding-drawer bill-drawer"
      aria-label={route.name}
      onCancel={(e) => {
        if (saving) e.preventDefault();
        else close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !saving) close();
      }}
    >
      <article>
        <header>
          <h2>{route.name}</h2>
          <button className="btn btn-light" aria-label="Close" disabled={saving} onClick={close}>
            <i className="ti ti-x" />
          </button>
        </header>
        {demo && <small>Simulation · Changes stay in this tab.</small>}
        {p ? (
          <>
            <div className="bill-heading mt-3">
              <strong>{fmtMoney(p.amount, p.currency)}</strong>
              <StatusPill status={p.status} />
            </div>
            <dl>
              <dt>Payment</dt>
              <dd>{p.id}</dd>
              <dt>Created</dt>
              <dd>{fmtDate(p.created, true)}</dd>
              <dt>Customer</dt>
              <dd>{p.customer}</dd>
              <dt>Provider</dt>
              <dd>{p.provider}</dd>
              <dt>Reference</dt>
              <dd>{p.reference || 'Unavailable'}</dd>
              {Number(p.requested) !== Number(p.amount) && (
                <>
                  <dt>Requested</dt>
                  <dd>{fmtMoney(p.requested, p.currency)}</dd>
                </>
              )}
              <dt>Wallet hold</dt>
              <dd>{p.hold}</dd>
              {p.failure && (
                <>
                  <dt>Failure</dt>
                  <dd>{statusLabel(p.failure)}</dd>
                </>
              )}
            </dl>
            {p.status === 'successful' && (
              <button className="btn btn-light mb-3" onClick={() => receipt(p, route)}>
                <i className="ti ti-download me-2" />
                Download receipt
              </button>
            )}
            {p.review && (
              <p>
                <strong>{statusLabel(p.review)}</strong>
                <br />
                {p.note}
              </p>
            )}
          </>
        ) : (
          <>
            <dl>
              <dt>Code</dt>
              <dd>{route.code}</dd>
              <dt>Provider</dt>
              <dd>{route.provider}</dd>
              <dt>Route</dt>
              <dd>{route.active ? 'Enabled' : 'Paused'}</dd>
              <dt>Provider status</dt>
              <dd>{route.provider_active ? route.health : 'disabled'}</dd>
              <dt>Paid · 30 days</dt>
              <dd>{fmtMoney(route.volume, route.currency)}</dd>
            </dl>
            <Link href={`/admin/bills/payments?biller=${route.id}`}>
              View payments <i className="ti ti-arrow-right" />
            </Link>
          </>
        )}
        {!p && route.pending ? (
          <p className="mt-3">Change awaiting approval.</p>
        ) : (
          <form className="mt-3" onSubmit={submit}>
            {p ? (
              <>
                <label htmlFor="bill-event">Review</label>
                <select
                  className="form-select mb-2"
                  id="bill-event"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                >
                  <option value="investigating">Investigating</option>
                  <option value="refund_review">Request refund review</option>
                  {matched && <option value="reconciled">Reconciled</option>}
                </select>
                <p>This records a review only. No funds move.</p>
              </>
            ) : (
              <p>
                {route.active
                  ? 'After approval, new payments to this biller will stop.'
                  : 'After approval, customers can select this biller again.'}
              </p>
            )}
            <label htmlFor="bill-note">Reason</label>
            <textarea
              id="bill-note"
              className="form-control mb-3"
              rows={3}
              minLength={5}
              maxLength={500}
              required
              placeholder="Ticket or evidence reference"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            {error && (
              <p className="text-danger" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn-primary" disabled={saving || reason.trim().length < 5}>
              {saving ? 'Saving…' : p ? 'Save review' : route.active ? 'Request pause' : 'Request activation'}
            </button>
          </form>
        )}
      </article>
    </dialog>
  );
}
