export interface Route {
  id: string;
  name: string;
  category: string;
  code: string;
  provider: string;
  provider_active: boolean;
  currency: string;
  active: boolean;
  pending: boolean;
  health: string;
  payments: number;
  successful: number;
  processing: number;
  failed: number;
  reversed: number;
  volume: string;
}

export interface Payment {
  id: string;
  biller_id: string;
  provider: string;
  customer: string;
  reference: string;
  currency: string;
  amount: string;
  requested: string;
  created: string;
  status: string;
  hold: string;
  failure: string;
  review: string;
  note: string;
}

export const categories: Record<string, [string, string]> = {
  airtime: ['Airtime', 'phone'],
  data: ['Data', 'device-mobile'],
  electricity: ['Electricity', 'bolt'],
  cable_tv: ['Cable TV', 'device-tv'],
  internet: ['Internet', 'wifi'],
  education: ['Education', 'school'],
};

export const demo = process.env.NEXT_PUBLIC_API_MOCK === '1';
export const pageSize = 25;

// Use a separate session-only dataset. A simulated edit must never call a wallet endpoint.
export function samples() {
  const services = [
    ['MTN Airtime', 'airtime', 'VTpass'],
    ['Ikeja Electric', 'electricity', 'Baxi'],
    ['Airtel Data', 'data', 'VTpass'],
    ['DStv', 'cable_tv', 'Baxi'],
    ['Spectranet', 'internet', 'VTpass'],
    ['WAEC PIN', 'education', 'Baxi'],
    ['Glo Airtime', 'airtime', 'VTpass'],
    ['Eko Electricity', 'electricity', 'Baxi'],
    ['GOtv', 'cable_tv', 'VTpass'],
    ['MTN Data', 'data', 'Baxi'],
  ];
  const payments: Payment[] = Array.from({ length: 48 }, (_, i) => {
    const idx = i % services.length;
    const status =
      i % 13 === 1
        ? 'failed'
        : i % 17 === 3
          ? 'processing'
          : i % 19 === 5
            ? 'pending'
            : i % 23 === 7
              ? 'reversed'
              : 'successful';
    const amount = String(
      [2000, 25000, 3500, 15700, 12000, 4500, 1000, 18000, 6200, 2500][idx] * (1 + Math.floor(i / 10)),
    );
    const review = JSON.parse(sessionStorage.getItem(`bill-review-BILL-${89240 - i}`) || '{}');
    return {
      id: `BILL-${89240 - i}`,
      biller_id: String(idx),
      provider: services[idx][2],
      customer: `*******${1826 + i * 73}`,
      reference: `BP-${596232 - i}`,
      currency: 'NGN',
      amount,
      requested: amount,
      created: new Date(Date.now() - (i * i + 1) * 900000).toISOString(),
      status,
      hold: status === 'successful' ? 'captured' : ['reversed', 'failed'].includes(status) ? 'released' : 'active',
      failure: status === 'failed' ? 'provider_declined' : '',
      review: review.outcome || '',
      note: review.reason || '',
    };
  });
  const routes: Route[] = services.map(([name, category, provider], i) => {
    const rows = payments.filter((p) => p.biller_id === String(i));
    const count = (status: string) => rows.filter((p) => p.status === status).length;
    return {
      id: String(i),
      name,
      category,
      code: name.toUpperCase().replaceAll(' ', '_'),
      provider,
      currency: 'NGN',
      provider_active: true,
      active: i !== 8,
      pending: !!sessionStorage.getItem(`bill-route-${i}`),
      health: 'healthy',
      payments: rows.length,
      successful: count('successful'),
      failed: count('failed'),
      processing: count('pending') + count('processing'),
      reversed: count('reversed'),
      volume: String(rows.reduce((sum, p) => sum + (p.status === 'successful' ? Number(p.amount) : 0), 0)),
    };
  });
  return { payments, routes };
}
