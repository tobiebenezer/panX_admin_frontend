'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui';
import { OrdersAndCustody, SAMPLE_ORDERS, SAMPLE_CUSTODY, SAMPLE_DIVIDENDS } from '@/components/admin/investments/OrdersAndCustody';
import { fmtMoney } from '@/lib/format';
import { useToast } from '@/components/Toast';

export function CustodyPreview() {
  const { toast } = useToast();
  const [dividends, setDividends] = useState(SAMPLE_DIVIDENDS);
  const [item, setItem] = useState<(typeof SAMPLE_DIVIDENDS)[number] | null>(null);
  const simulate = () => {
    if (item?.status !== 'READY_TO_DISTRIBUTE') return;
    setDividends(prev => prev.map(row => row.id === item.id ? { ...row, status: 'SIMULATED' } : row));
    setItem(null);
    toast('success', 'Distribution simulated.');
  };

  return (
    <div>
      <OrdersAndCustody
        orders={SAMPLE_ORDERS}
        custody={SAMPLE_CUSTODY}
        dividends={dividends}
        onOpenDividendModal={setItem}
      />

      {/* Dividend Execution Confirmation Modal */}
      {item && (
        <Modal
          open
          title={`Simulate dividend: ${item.ticker}`}
          onClose={() => setItem(null)}
          footer={
            <div className="d-flex justify-content-end gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setItem(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-success text-white"
                style={{ backgroundColor: '#16B364', borderColor: '#16B364' }}
                onClick={simulate}
              >
                Simulate payout
              </button>
            </div>
          }
        >
          <div className="fs-13">
            <p className="text-secondary mb-3">
              No funds will move.
            </p>
            <div className="bg-light p-3 rounded mb-3 font-monospace">
              <div className="d-flex justify-content-between mb-1">
                <span>Per Share Rate:</span>
                <strong>{fmtMoney(item.amountPerShare, item.currency)}</strong>
              </div>
              <div className="d-flex justify-content-between mb-1">
                <span>Eligible Shares:</span>
                <strong>{item.eligibleShares.toLocaleString()}</strong>
              </div>
              <div className="d-flex justify-content-between mb-1">
                <span>Gross Distribution:</span>
                <strong>{fmtMoney(item.amountPerShare * item.eligibleShares, item.currency)}</strong>
              </div>
              <div className="d-flex justify-content-between text-muted border-top pt-1 mt-1">
                <span>Withholding (10%):</span>
                <span>{fmtMoney(item.amountPerShare * item.eligibleShares * 0.1, item.currency)}</span>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
