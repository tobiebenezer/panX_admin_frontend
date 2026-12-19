const requests = [
  {
    id: 'APPR-8901',
    action_type: 'REFUND_PAYOUT',
    title: 'Refund ₦2,450,000 for TX-NGN-994102',
    target_entity: 'TX-NGN-994102 (Customer: Chioma Okonjo)',
    maker_name: 'Emeka Eze',
    maker_id: 'usr-emeka',
    impact_level: 'CRITICAL',
    status: 'PENDING',
    created_at: new Date(Date.now() - 35 * 60000).toISOString(),
    reason: 'Commercial bank reversed NIP outbound leg due to NIBSS switch timeout. Re-crediting user NGN wallet.',
    details: { amount: 2450000, currency: 'NGN', corridor: 'NGN_USD' },
  },
  {
    id: 'APPR-8902',
    action_type: 'SECURITY_DELIST',
    title: 'Halt trading on MTN Nigeria Communications (NGX:MTNN)',
    target_entity: 'NGX:MTNN',
    maker_name: 'Aliko Adeleke',
    maker_id: 'USR-8812',
    impact_level: 'CRITICAL',
    status: 'PENDING',
    created_at: new Date(Date.now() - 50 * 60000).toISOString(),
    reason: 'Corporate action: mandatory trading suspension pending share buyback announcement.',
    details: { ticker: 'MTNN', market: 'NGX' },
  },
  {
    id: 'APPR-8903',
    action_type: 'TREASURY_DIFFERENCE',
    title: 'Reconcile Flutterwave NGN balance',
    target_entity: 'FLW-FLOAT-NGN',
    maker_name: 'Emeka Eze',
    maker_id: 'usr-emeka',
    impact_level: 'HIGH',
    status: 'PENDING',
    created_at: new Date(Date.now() - 110 * 60000).toISOString(),
    reason: 'Variance of ₦14,200.00 between batch settlement report and provider ledger.',
    details: { variance: 14200, currency: 'NGN' },
  },
];

// Demo decisions last for the current browser tab only.
export function demoApprovals(path: string, method: string, body: unknown) {
  const url = new URL(path, 'http://localhost');
  const status = url.searchParams.get('status')?.toUpperCase();
  const key = 'kobotap-demo-approvals';
  const decisions = JSON.parse(sessionStorage.getItem(key) || '{}');
  if (method === 'POST') {
    const [, , , id, action] = url.pathname.split('/');
    if (!requests.some(item => item.id === id) || !['approve', 'reject'].includes(action)) {
      throw new Error('Unknown demo request.');
    }
    decisions[id] = { status: action === 'approve' ? 'APPROVED' : 'REJECTED', rejection_reason: (body as {reason?: string})?.reason };
    sessionStorage.setItem(key, JSON.stringify(decisions));
  }
  const items = requests.map(item => ({ ...item, ...decisions[item.id] }))
    .filter(item => !status || item.status === status);
  return { items, approvals: items, total: items.length };
}
