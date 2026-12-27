'use client';

import { useCallback, useEffect, useRef, useState, FormEvent } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Card, DataTable, ErrorState, Modal, PageHeader, StatusPill } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, appendDateParams, inDateRange } from '@/lib/dateFilter';
import { useToast } from '@/components/Toast';

export default function StalledTransactionsPage() {
  const { toast } = useToast();
  const [stalled, setStalled] = useState<any[] | null>(null);
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Intervention Modal
  const [selectedTx, setSelectedTx] = useState<any | null>(null);
  const [action, setAction] = useState<'force_complete' | 'retry' | 'reverse'>('retry');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const opened = useRef(false);
  const loadStalled = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    appendDateParams(params, dateRange);
    const qs = params.toString();
    api
      .get(`/admin/transactions/stalled${qs ? `?${qs}` : ''}`)
      .then((res: any) => {
        const rows = listOf(res, 'transactions', 'items').filter((row: any) =>
          inDateRange(row.updated_at || row.created_at, dateRange)
        );
        setStalled(rows);
        if (!opened.current) {
          opened.current = true;
          const id = new URLSearchParams(location.search).get('id');
          if (id) setSelectedTx(rows.find(row => row.id === id) || null);
        }
        setError(null);
      })
      .catch((err) => {
        setStalled([]);
        setError(err);
        toast('error', err.message || 'Could not load stalled queue');
      })
      .finally(() => setLoading(false));
  }, [dateRange, toast]);

  useEffect(() => {
    loadStalled();
  }, [loadStalled]);

  function submitIntervention(e: FormEvent) {
    e.preventDefault();
    if (!selectedTx || !reason.trim()) return;
    setSubmitting(true);
    api
      .post(`/admin/transactions/${encodeURIComponent(selectedTx.id)}/resolve`, {
        action,
        reason: reason.trim(),
      })
      .then((res: any) => {
        toast('success', `Intervention completed: ${res.current_state}`);
        setSelectedTx(null);
        setReason('');
        loadStalled();
      })
      .catch((err: any) => {
        toast('error', err.message || 'Intervention failed');
      })
      .finally(() => setSubmitting(false));
  }

  return (
    <div>
      <PageHeader
        title="Stalled payments"
        actions={
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={loadStalled}>
              Refresh
            </button>
            <Link href="/admin/transactions" className="btn btn-outline-secondary btn-sm">
              Ledger
            </Link>
          </div>
        }
      />

      <Card className="shadow-sm border-0">
        <div className="mb-3">
          <DateRangeFilter value={dateRange} onChange={setDateRange} ariaLabel="Filter stalled payments by date" />
        </div>
        {error ? (
          <ErrorState error={error} />
        ) : (
          <DataTable
            columns={['Payment', 'Inflow', 'Payout', 'Failure', 'Updated', 'Action']}
            rows={stalled}
            emptyTitle="No stalled payments"
            render={st => [
              <strong key="ref">{st.id}</strong>,
              `${st.input_amount} ${st.input_asset_or_currency || st.input_asset || ''}`,
              <strong key="out">{st.output_amount} {st.output_currency}</strong>,
              <span key="failure" className="text-danger">{st.failure_reason || st.failure_code || st.current_state?.replaceAll('_', ' ')}</span>,
              fmtDate(st.updated_at || st.created_at),
              <button key="review" className="btn btn-outline-primary btn-sm" onClick={() => {
                setReason(''); setAction('retry'); setSelectedTx(st);
              }}>Resolve</button>,
            ]}
          />
        )}
      </Card>

      {/* Intervention Modal */}
      {selectedTx && (
        <Modal
          title={`Payment ${selectedTx.id}`}
          open={Boolean(selectedTx)}
          onClose={() => setSelectedTx(null)}
        >
          <form onSubmit={submitIntervention}>
            <p className="fw-bold">{selectedTx.output_amount} {selectedTx.output_currency} {selectedTx.recipient_name}</p>
            <p className="text-danger">{selectedTx.failure_reason || selectedTx.failure_code}</p>
            <div className="mb-3">
              <label className="form-label fs-13 fw-semibold" htmlFor="payment-action">Action</label>
              <select id="payment-action"
                className="form-select"
                value={action}
                onChange={(e) => setAction(e.target.value as any)}
              >
                <option value="retry">Retry payout</option>
                <option value="force_complete">Mark as paid externally</option>
                <option value="reverse">Reverse and refund sender</option>
              </select>
              <p className="mt-2 text-danger" role="status">
                {action === 'retry' ? 'Check the provider first to avoid paying twice.' :
                  action === 'reverse' ? 'This reverses the payment and refunds the sender.' :
                  'Only confirm if the recipient has received the money.'}
              </p>
            </div>

            <div className="mb-3">
              <label className="form-label fs-13 fw-semibold" htmlFor="payment-reason">Reason</label>
              <textarea id="payment-reason"
                className="form-control"
                rows={3}
                placeholder="Ticket or bank reference"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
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
                className={`btn btn-sm ${action === 'reverse' ? 'btn-danger' : 'btn-primary'}`}
                disabled={submitting || !reason.trim()}
              >
                {submitting ? 'Executing…' : action === 'retry' ? 'Retry payout' : action === 'reverse' ? 'Reverse and refund' : 'Mark as paid externally'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
