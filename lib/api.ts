import { demoApprovals } from './demoApprovals';

/* Pan-African Exchange — API client (TypeScript port of web/assets/js/api.js).
 * Plain-JSON Chi backend at /v1. Opaque rotating tokens in localStorage with
 * single-flight refresh on 401. Includes graceful dummy fallback engine for prototype & simulation mode. */

export const ACCESS_KEY = 'pae_access_token';
export const REFRESH_KEY = 'pae_refresh_token';

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ACCESS_KEY);
}
export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(REFRESH_KEY);
}
export function setTokens(access?: string, refresh?: string): void {
  if (access) localStorage.setItem(ACCESS_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
}
export function clearTokens(): void {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export class ApiError extends Error {
  status: number;
  payload: Record<string, unknown>;
  constructor(status: number, payload?: Record<string, unknown>) {
    const p = payload || {};
    super((p.error as string) || (p.message as string) || `Request failed (${status})`);
    this.name = 'ApiError';
    this.status = status;
    this.payload = p;
  }
}

let refreshing: Promise<string> | null = null;
let redirectingToLogin = false;

function handleSessionExpired(): void {
  if (typeof window === 'undefined') return;
  if (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1') return;
  const pathname = window.location.pathname || '';
  if (
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/two-factor') ||
    pathname.startsWith('/forgot-password') ||
    pathname.startsWith('/reset-password') ||
    pathname.startsWith('/verify-email')
  ) {
    clearTokens();
    return;
  }
  clearTokens();
  if (redirectingToLogin) return;
  redirectingToLogin = true;
  const next = `${pathname}${window.location.search || ''}`;
  window.location.replace(`/login?next=${encodeURIComponent(next)}&reason=session_expired`);
}

export function getApiBaseUrl(): string {
  if (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_BASE_URL) {
    return process.env.NEXT_PUBLIC_API_BASE_URL.replace(/\/+$/, '');
  }
  return '';
}

function refreshTokens(): Promise<string> {
  if (refreshing) return refreshing;
  const baseUrl = getApiBaseUrl();
  refreshing = fetch(`${baseUrl}/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: getRefreshToken() }),
  })
    .then((res) => {
      if (!res.ok) throw new Error('refresh failed');
      return res.json();
    })
    .then((data: any) => {
      const tokens = data?.tokens || data || {};
      if (!tokens.access_token) throw new Error('refresh response missing access_token');
      setTokens(tokens.access_token, tokens.refresh_token);
      return tokens.access_token;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  anonymous?: boolean;
}

/* Fallback response generator so pages never show 404s when live backend endpoints are unconfigured */
function resolveDummyFallback(path: string, method: string = 'GET', body?: unknown): any {
  const cleanPath = path.split('?')[0].replace(/\/+$/, '');
  const m = method.toUpperCase();

  if (cleanPath.startsWith('/admin/approvals')) return demoApprovals(path, m, body);
  if (cleanPath === '/admin/auth/mfa-policy') {
    const pKey = 'demo.mfaPolicy';
    const current = JSON.parse(sessionStorage.getItem(pKey) || 'null') || {
      authenticator_app_enabled: true,
      enforce_for_superadmin: true,
      reason: 'Initial launch default',
      updated_at: new Date().toISOString(),
    };
    if (m === 'PUT' && body && typeof body === 'object') {
      const payload = body as { authenticator_app_enabled?: boolean; reason?: string };
      const updated = {
        ...current,
        authenticator_app_enabled: Boolean(payload.authenticator_app_enabled),
        enforce_for_superadmin: true,
        reason: payload.reason || 'Updated by administrator',
        updated_at: new Date().toISOString(),
      };
      sessionStorage.setItem(pKey, JSON.stringify(updated));
      return updated;
    }
    return current;
  }
  if (/^\/admin\/users\/[^/]+\/mfa\/disable$/.test(cleanPath) && m === 'POST') {
    const userId = cleanPath.split('/')[3];
    return { disabled: true, user_id: userId, removed_methods: 1 };
  }
  if (cleanPath === '/admin/notifications/delivery-summary') {
    return { queued: 4, sent: 128, delivered: 1240, failed: 2, dead_letter: 0 };
  }
  if (cleanPath === '/admin/notifications/broadcasts') {
    const bKey = 'demo.adminBroadcasts';
    const all: any[] = JSON.parse(sessionStorage.getItem(bKey) || '[]');
    const qs = new URLSearchParams(path.includes('?') ? path.split('?')[1] : '');
    const fromRaw = qs.get('from');
    const toRaw = qs.get('to');
    const fromTs = fromRaw ? Date.parse(fromRaw) : NaN;
    const toTs = toRaw ? Date.parse(toRaw) : NaN;
    const items = all.filter((item) => {
      const ts = Date.parse(item.created_at || '');
      if (!Number.isNaN(fromTs) && (Number.isNaN(ts) || ts < fromTs)) return false;
      if (!Number.isNaN(toTs) && (Number.isNaN(ts) || ts > toTs)) return false;
      return true;
    });
    const limit = Math.max(1, Number(qs.get('limit') || 10));
    const offset = Math.max(0, Number(qs.get('offset') || 0));
    return { items: items.slice(offset, offset + limit), total: items.length, limit, offset };
  }
  if (cleanPath === '/admin/notifications/broadcast' && m === 'POST' && body && typeof body === 'object') {
    const bKey = 'demo.adminBroadcasts';
    const p = body as any;
    const channels: string[] = Array.isArray(p.channels) ? p.channels : ['email', 'in_app'];
    const recipients = p.target_mode === 'single_email' ? 1 : 48;
    const record = {
      broadcast_id: `BC-${Date.now()}`,
      title: p.title || 'Announcement',
      subject: p.subject || p.title || 'Announcement',
      body: p.body || '',
      category: p.category || 'product',
      channels,
      target_summary: p.target_mode === 'single_email' ? p.recipient_email : `Segment: ${p.segment || 'all_active'}`,
      recipients_targeted: recipients,
      email_queued: channels.includes('email') ? recipients : 0,
      in_app_created: channels.includes('in_app') ? recipients : 0,
      cta_label: p.cta_label || '',
      cta_url: p.cta_url || '',
      created_at: new Date().toISOString(),
    };
    const existing = JSON.parse(sessionStorage.getItem(bKey) || '[]');
    sessionStorage.setItem(bKey, JSON.stringify([record, ...existing].slice(0, 50)));
    return record;
  }
  if (cleanPath === '/admin/notifications/banners' || cleanPath.startsWith('/admin/notifications/banners/')) {
    const bnKey = 'demo.adminBanners';
    const now = Date.now();
    const seeded = [
      {
        id: '00000000-0000-4000-8000-000000000001',
        title: 'Upstream banking rail maintenance',
        message: 'Intermittent delays expected for NGN local bank payouts between 01:00 and 03:00 UTC on Sunday.',
        target_audience: 'ngn_payouts',
        severity: 'maintenance',
        status: 'active',
        cta_label: 'View status',
        cta_url: 'https://kobotap.com/status',
        created_at: new Date(now - 3600_000 * 2).toISOString(),
        updated_at: new Date(now - 3600_000 * 2).toISOString(),
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        title: 'US stock market hours notice',
        message: 'NYSE and NASDAQ trading hours adjusted to 14:30 to 21:00 West Africa Time.',
        target_audience: 'us_equities',
        severity: 'info',
        status: 'active',
        cta_label: '',
        cta_url: '',
        created_at: new Date(now - 3600_000 * 14).toISOString(),
        updated_at: new Date(now - 3600_000 * 14).toISOString(),
      },
      {
        id: '00000000-0000-4000-8000-000000000003',
        title: 'Verify identity for higher FX limits',
        message: 'Complete BVN and ID verification to raise your daily international transfer limit.',
        target_audience: 'basic',
        severity: 'info',
        status: 'active',
        cta_label: 'Complete verification',
        cta_url: '/kyc',
        created_at: new Date(now - 86400_000 * 1).toISOString(),
        updated_at: new Date(now - 86400_000 * 1).toISOString(),
      },
      {
        id: '00000000-0000-4000-8000-000000000004',
        title: 'Scheduled card processor review',
        message: 'USD card top-ups may take up to 5 minutes during Tuesday night maintenance.',
        target_audience: 'all_active',
        severity: 'warning',
        status: 'scheduled',
        cta_label: '',
        cta_url: '',
        created_at: new Date(now - 86400_000 * 2).toISOString(),
        updated_at: new Date(now - 86400_000 * 2).toISOString(),
      },
      {
        id: '00000000-0000-4000-8000-000000000005',
        title: 'Business invoice settlements live',
        message: 'Business accounts can now settle GBP and EUR vendor payouts directly from wallet balances.',
        target_audience: 'business',
        severity: 'info',
        status: 'active',
        cta_label: 'Open exchange',
        cta_url: '/exchange',
        created_at: new Date(now - 86400_000 * 4).toISOString(),
        updated_at: new Date(now - 86400_000 * 4).toISOString(),
      },
      {
        id: '00000000-0000-4000-8000-000000000006',
        title: 'Previous weekend NIP window complete',
        message: 'All queued local bank transfers from last weekend have settled.',
        target_audience: 'ngn_payouts',
        severity: 'maintenance',
        status: 'expired',
        cta_label: '',
        cta_url: '',
        created_at: new Date(now - 86400_000 * 7).toISOString(),
        updated_at: new Date(now - 86400_000 * 6).toISOString(),
      },
      {
        id: '00000000-0000-4000-8000-000000000007',
        title: 'Holiday market closure advisory',
        message: 'US equities settlement resumes on the next business day.',
        target_audience: 'us_equities',
        severity: 'info',
        status: 'expired',
        cta_label: '',
        cta_url: '',
        created_at: new Date(now - 86400_000 * 12).toISOString(),
        updated_at: new Date(now - 86400_000 * 10).toISOString(),
      },
    ];
    const banners: any[] = JSON.parse(sessionStorage.getItem(bnKey) || 'null') || seeded;
    if (cleanPath === '/admin/notifications/banners' && m === 'GET') {
      const qs = new URLSearchParams(path.includes('?') ? path.split('?')[1] : '');
      const status = (qs.get('status') || '').toLowerCase();
      const fromRaw = qs.get('from');
      const toRaw = qs.get('to');
      const fromTs = fromRaw ? Date.parse(fromRaw) : NaN;
      const toTs = toRaw ? Date.parse(toRaw) : NaN;
      const limit = Math.max(1, Number(qs.get('limit') || 6));
      const offset = Math.max(0, Number(qs.get('offset') || 0));
      const filtered = banners.filter((b) => {
        if (status && b.status !== status) return false;
        const ts = Date.parse(b.created_at || '');
        if (!Number.isNaN(fromTs) && (Number.isNaN(ts) || ts < fromTs)) return false;
        if (!Number.isNaN(toTs) && (Number.isNaN(ts) || ts > toTs)) return false;
        return true;
      });
      return { items: filtered.slice(offset, offset + limit), total: filtered.length, limit, offset };
    }
    if (cleanPath === '/admin/notifications/banners' && m === 'POST' && body && typeof body === 'object') {
      const p = body as any;
      const nowIso = new Date().toISOString();
      const created = {
        id: `00000000-0000-4000-8000-${String(Date.now()).slice(-12)}`,
        title: p.title || 'Banner',
        message: p.message || '',
        target_audience: p.target_audience || 'all_active',
        severity: p.severity || 'info',
        status: p.status || 'active',
        cta_label: p.cta_label || '',
        cta_url: p.cta_url || '',
        created_at: nowIso,
        updated_at: nowIso,
      };
      sessionStorage.setItem(bnKey, JSON.stringify([created, ...banners]));
      return created;
    }
    if (/^\/admin\/notifications\/banners\/[^/]+\/status$/.test(cleanPath) && m === 'PATCH' && body && typeof body === 'object') {
      const bannerId = cleanPath.split('/')[4];
      const nextStatus = (body as any).status || 'expired';
      const next = banners.map((b) => (b.id === bannerId ? { ...b, status: nextStatus, updated_at: new Date().toISOString() } : b));
      sessionStorage.setItem(bnKey, JSON.stringify(next));
      return next.find((b) => b.id === bannerId) || { id: bannerId, status: nextStatus };
    }
    if (/^\/admin\/notifications\/banners\/[^/]+$/.test(cleanPath) && m === 'DELETE') {
      const bannerId = cleanPath.split('/')[4];
      sessionStorage.setItem(bnKey, JSON.stringify(banners.filter((b) => b.id !== bannerId)));
      return null;
    }
  }
  if (cleanPath === '/admin/corridors/payout-routing' || cleanPath === '/admin/corridors/payout-routing/history') {
    const sKey = 'demo.payoutRoutingSettings';
    const hKey = 'demo.payoutRoutingHistory';
    const nowIso = new Date().toISOString();
    const settings: any[] = JSON.parse(sessionStorage.getItem(sKey) || 'null') || [
      {
        id: 'PR-NGN-NG',
        currency_code: 'NGN',
        country_iso2: 'NG',
        destination_type: 'bank_account',
        mode: 'direct_settlement',
        direct_provider_name: 'quidax',
        float_provider_name: 'eversend',
        active_payout_provider: 'quidax',
        reason: 'Default Day-1 Option A: direct settlement payout without float splitting',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: 'PR-USD-US',
        currency_code: 'USD',
        country_iso2: 'US',
        destination_type: 'bank_account',
        mode: 'direct_settlement',
        direct_provider_name: 'quidax',
        float_provider_name: 'eversend',
        active_payout_provider: 'quidax',
        reason: 'Default Day-1 Option A: direct settlement payout without float splitting',
        created_at: nowIso,
        updated_at: nowIso,
      },
    ];
    const history: any[] = JSON.parse(sessionStorage.getItem(hKey) || 'null') || [];
    if (cleanPath.endsWith('/history')) {
      return { history };
    }
    if (m === 'PUT' && body && typeof body === 'object') {
      const b = body as Record<string, string>;
      const cur = (b.currency_code || 'NGN').toUpperCase();
      const cty = (b.country_iso2 || 'NG').toUpperCase();
      const dst = (b.destination_type || 'bank_account').toLowerCase();
      const nextMode = (b.mode || 'direct_settlement').toLowerCase();
      const direct = (b.direct_provider_name || 'quidax').toLowerCase();
      const flt = (b.float_provider_name || 'eversend').toLowerCase();
      let existing = settings.find(
        (s) => s.currency_code === cur && s.country_iso2 === cty && s.destination_type === dst
      );
      const prevMode = existing ? existing.mode : '';
      const active = nextMode === 'prefunded_float' ? flt : direct;
      const fallback = nextMode === 'prefunded_float' ? direct : undefined;
      if (existing) {
        Object.assign(existing, {
          mode: nextMode,
          direct_provider_name: direct,
          float_provider_name: flt,
          active_payout_provider: active,
          fallback_payout_provider: fallback,
          reason: b.reason || '',
          updated_at: nowIso,
        });
      } else {
        existing = {
          id: `PR-${cur}-${cty}`,
          currency_code: cur,
          country_iso2: cty,
          destination_type: dst,
          mode: nextMode,
          direct_provider_name: direct,
          float_provider_name: flt,
          active_payout_provider: active,
          fallback_payout_provider: fallback,
          reason: b.reason || '',
          created_at: nowIso,
          updated_at: nowIso,
        };
        settings.push(existing);
      }
      history.unshift({
        id: history.length + 1,
        currency_code: cur,
        country_iso2: cty,
        destination_type: dst,
        previous_mode: prevMode,
        new_mode: nextMode,
        direct_provider_name: direct,
        float_provider_name: flt,
        reason: b.reason || '',
        changed_at: nowIso,
      });
      sessionStorage.setItem(sKey, JSON.stringify(settings));
      sessionStorage.setItem(hKey, JSON.stringify(history));
      return existing;
    }
    return { settings };
  }
  if (cleanPath === '/quotes' && m === 'POST') {
    const input = body as { source_amount: string; destination_currency: string };
    const rate = input.destination_currency === 'NGN' ? 1550 : 15.5;
    return {
      id: `demo-${Date.now()}`, ...input, mid_market_rate: rate, platform_fee: 0,
      destination_amount: (Number(input.source_amount) * rate).toFixed(2),
      expires_at: new Date(Date.now() + 60000).toISOString(),
    };
  }
  if (cleanPath === '/transactions' && m === 'POST') {
    return { status: 'simulated', reference: `demo-${Date.now()}`, created_at: new Date().toISOString() };
  }
  if (cleanPath === '/beneficiaries' || cleanPath.startsWith('/beneficiaries/')) {
    const key = 'demo.beneficiaries';
    let rows = JSON.parse(sessionStorage.getItem(key) || 'null') || [
      { id: 'BEN-01', name: 'Chioma Adeleke', destination_type: 'bank_account', destination_masked: '••••6789', country_code: 'NG', currency: 'NGN' },
      { id: 'BEN-02', name: 'Kwame Mensah', destination_type: 'bank_account', destination_masked: '••••3210', country_code: 'GH', currency: 'GHS' },
    ];
    const id = cleanPath.split('/')[2];
    const input = body as Record<string, string>;
    if (m === 'POST') rows.push({
      id: `demo-${Date.now()}`, nickname: input.nickname, destination_type: input.destination_type,
      destination_masked: `••••${input.destination.slice(-4)}`, country_code: input.country_code,
    });
    if (m === 'PATCH') rows = rows.map((row: { id: string }) => row.id === id ? { ...row, nickname: input.nickname } : row);
    if (m === 'DELETE') rows = rows.filter((row: { id: string }) => row.id !== id);
    sessionStorage.setItem(key, JSON.stringify(rows));
    return { beneficiaries: rows, items: rows };
  }
  if (cleanPath === '/notifications/preferences') {
    const key = 'demo.notificationChannels';
    const preferences = JSON.parse(sessionStorage.getItem(key) || 'null') ||
      ['wallet_credit', 'dividend'].flatMap(key => ['email', 'sms', 'push'].map(channel =>
        ({ key, channel, enabled: channel === 'email', mandatory: false })));
    if (m === 'PUT' && body && typeof body === 'object' && 'preferences' in body && Array.isArray(body.preferences)) {
      for (const row of preferences) Object.assign(row, body.preferences.find(update => update.key === row.key && update.channel === row.channel));
      sessionStorage.setItem(key, JSON.stringify(preferences));
    }
    return { preferences };
  }
  if (cleanPath.startsWith('/notifications')) {
    const key = 'demo.notifications';
    let rows: { id: string; type: string; read_at: string | null }[] =
      JSON.parse(sessionStorage.getItem(key) || 'null') || [
        { id: 'NOTIF-01', type: 'wallet', title: 'Wallet credited', body: '₦2,450,000 received via NIP.', read_at: null, created_at: new Date().toISOString() },
        { id: 'NOTIF-02', type: 'dividend', title: 'Dividend received', body: '$45.20 received for NVDA.', read_at: '2026-10-09', created_at: new Date(Date.now() - 86400000).toISOString() },
      ];
    const id = cleanPath.split('/')[2];
    if (m === 'DELETE') rows = rows.filter(row => row.id !== id);
    if (m === 'PATCH' || m === 'POST') {
      for (const row of rows) if (id === 'read-all' || id === row.id) row.read_at ||= new Date().toISOString();
    }
    sessionStorage.setItem(key, JSON.stringify(rows));
    const query = new URLSearchParams(path.split('?')[1]);
    const notifications = rows.filter(row =>
      (query.get('unread_only') !== 'true' || !row.read_at) &&
      (!query.get('category') || query.get('category') === row.type));
    return { notifications, items: notifications };
  }

  // For any write mutation, return success
  if (m === 'POST' || m === 'PUT' || m === 'PATCH' || m === 'DELETE') {
    return {
      success: true,
      status: 'success',
      current_state: 'completed',
      message: 'Operation executed successfully',
      id: `SIM-${Date.now().toString().slice(-6)}`,
    };
  }

  // Auth / Current user profile
  if (cleanPath === '/auth/me' || cleanPath === '/profile') {
    return {
      user: {
        id: 'USR-8812',
        email: 'aliko.adeleke@apexfinance.internal',
        full_name: 'Aliko Adeleke',
        department: 'Executive Leadership',
        roles: ['superadmin', 'operations', 'compliance'],
        mfa_configured: true,
      },
      profile: {
        id: 'USR-8812',
        email: 'aliko.adeleke@apexfinance.internal',
        full_name: 'Aliko Adeleke',
        phone: '+234 803 992 1102',
        country: 'NG',
      },
      account_tier: { name: 'Tier 3 (Institutional)', daily_limit: 1000000, monthly_limit: 10000000 },
      tier: { name: 'Tier 3 (Institutional)', daily_limit: 1000000, monthly_limit: 10000000 },
    };
  }

  // Dashboard
  if (cleanPath === '/admin/dashboard') {
    return {
      metrics: { total_volume: 14820400, active_users: 18490, open_issues: 3 },
      corridors: [
        { code: 'USD/NGN', source_asset: 'USD', destination_asset: 'NGN', status: 'active' },
        { code: 'EUR/GHS', source_asset: 'EUR', destination_asset: 'GHS', status: 'active' },
        { code: 'USDT/KES', source_asset: 'USDT', destination_asset: 'KES', status: 'active' },
      ],
      items: [],
    };
  }

  // Corridors & Assets
  if (cleanPath === '/corridors') return {
    corridors: ['NGN', 'GHS'].map(destination_currency => ({
      source_asset: 'USDT', destination_currency, destination_country_iso2: destination_currency.slice(0, 2), is_active: true,
    })),
  };
  if (cleanPath.startsWith('/admin/corridors')) {
    return {
      corridors: [
        { code: 'USD/NGN', source_asset: 'USD', destination_asset: 'NGN', status: 'active' },
        { code: 'EUR/GHS', source_asset: 'EUR', destination_asset: 'GHS', status: 'active' },
        { code: 'USDT/KES', source_asset: 'USDT', destination_asset: 'KES', status: 'active' },
      ],
      items: [
        { code: 'USD/NGN', source_asset: 'USD', destination_asset: 'NGN', status: 'active' },
        { code: 'EUR/GHS', source_asset: 'EUR', destination_asset: 'GHS', status: 'active' },
        { code: 'USDT/KES', source_asset: 'USDT', destination_asset: 'KES', status: 'active' },
      ],
    };
  }

  if (cleanPath === '/assets') {
    return {
      items: [
        { symbol: 'USDT', network_code: 'TRON', destination_currencies: ['NGN', 'GHS'] },
        { symbol: 'USDT', network_code: 'ETHEREUM', destination_currencies: ['NGN'] },
      ],
    };
  }

  // Fee schedules
  if (cleanPath.startsWith('/admin/fees/schedules')) {
    return {
      schedules: [
        { id: 'FEE-101', segment: 'individual', fee_type: 'percentage', fee_value: 1.5, min_fee: 1.0, max_fee: 50.0, is_active: true, effective_from: '2026-01-01' },
        { id: 'FEE-102', segment: 'corporate', fee_type: 'percentage', fee_value: 0.9, min_fee: 5.0, max_fee: 250.0, is_active: true, effective_from: '2026-01-01' },
        { id: 'FEE-103', segment: 'institutional', fee_type: 'percentage', fee_value: 0.45, min_fee: 25.0, max_fee: 1000.0, is_active: true, effective_from: '2026-01-01' },
      ],
      items: [
        { id: 'FEE-101', segment: 'individual', fee_type: 'percentage', fee_value: 1.5, min_fee: 1.0, max_fee: 50.0, is_active: true, effective_from: '2026-01-01' },
        { id: 'FEE-102', segment: 'corporate', fee_type: 'percentage', fee_value: 0.9, min_fee: 5.0, max_fee: 250.0, is_active: true, effective_from: '2026-01-01' },
        { id: 'FEE-103', segment: 'institutional', fee_type: 'percentage', fee_value: 0.45, min_fee: 25.0, max_fee: 1000.0, is_active: true, effective_from: '2026-01-01' },
      ],
    };
  }

  if (cleanPath.startsWith('/admin/fees/change-log')) {
    return {
      changes: [
        { id: 'AUD-FEE-01', schedule_id: 'FEE-103', action: 'fee_tier_adjusted', actor_id: 'Aliko Adeleke', reason: 'High-volume institutional volume rebate', created_at: new Date(Date.now() - 3600000).toISOString() },
        { id: 'AUD-FEE-02', schedule_id: 'FEE-101', action: 'schedule_activated', actor_id: 'Fatima Kyari', reason: 'Retail quote pricing base rate', created_at: new Date(Date.now() - 86400000).toISOString() },
      ],
      items: [],
    };
  }

  // Transactions
  if (cleanPath === '/admin/control-dashboard') {
    return { pending_kyc_reviews: 3, open_disputes: 1 };
  }
  if (cleanPath === '/admin/transactions/stalled') {
    return {
      transactions: [
        { id: 'TX-90123', input_asset_or_currency: 'USD', output_currency: 'NGN', input_amount: '2,500.00', output_amount: '3,875,000.00', current_state: 'stalled_awaiting_provider', failure_reason: 'Flutterwave upstream 504 gateway timeout', updated_at: new Date().toISOString() },
        { id: 'TX-90124', input_asset_or_currency: 'USDT', output_currency: 'KES', input_amount: '1,000.00', output_amount: '130,000.00', current_state: 'stalled_awaiting_provider', failure_reason: 'YellowCard webhook callback delay', updated_at: new Date().toISOString() },
      ],
      items: [
        { id: 'TX-90123', input_asset_or_currency: 'USD', output_currency: 'NGN', input_amount: '2,500.00', output_amount: '3,875,000.00', current_state: 'stalled_awaiting_provider', failure_reason: 'Flutterwave upstream 504 gateway timeout', updated_at: new Date().toISOString() },
        { id: 'TX-90124', input_asset_or_currency: 'USDT', output_currency: 'KES', input_amount: '1,000.00', output_amount: '130,000.00', current_state: 'stalled_awaiting_provider', failure_reason: 'YellowCard webhook callback delay', updated_at: new Date().toISOString() },
      ],
      total: 2,
    };
  }

  if (cleanPath.startsWith('/admin/transactions') || cleanPath === '/transactions' || cleanPath.startsWith('/transactions/')) {
    const sample = {
      items: [
        { id: 'TX-89210', corridor_code: 'USD/NGN', input_asset: 'USD', input_amount: '500.00', output_currency: 'NGN', output_amount: '775,000.00', user_email: 'chioma@example.com', recipient_name: 'Chioma Okonjo', current_state: 'completed', payout_mode: 'instant_nip', created_at: new Date(Date.now() - 15 * 60000).toISOString() },
        { id: 'TX-89211', corridor_code: 'EUR/GHS', input_asset: 'EUR', input_amount: '200.00', output_currency: 'GHS', output_amount: '3,100.00', user_email: 'kwame@example.com', recipient_name: 'Kwame Mensah', current_state: 'completed', payout_mode: 'mobile_money', created_at: new Date(Date.now() - 45 * 60000).toISOString() },
        { id: 'TX-89212', corridor_code: 'USD/NGN', input_asset: 'USD', input_amount: '1,200.00', output_currency: 'NGN', output_amount: '1,860,000.00', user_email: 'emeka@example.com', recipient_name: 'Emeka Eze', current_state: 'payout_pending', payout_mode: 'instant_nip', created_at: new Date(Date.now() - 60 * 60000).toISOString() },
      ],
      total: 3,
    };
    if (cleanPath.startsWith('/admin/')) return sample;
    const items = sample.items.map(row => ({
      ...row, source_asset: row.input_asset, source_amount: row.input_amount.replaceAll(',', ''),
      destination_currency: row.output_currency, destination_amount: row.output_amount.replaceAll(',', ''),
      status: row.current_state === 'payout_pending' ? 'pending' : row.current_state,
    }));
    if (cleanPath.endsWith('/events')) return { events: [] };
    if (cleanPath !== '/transactions') return { transaction: items.find(row => row.id === cleanPath.split('/')[2]) };
    return { items, total: items.length };
  }

  // Users & Staff
  if (cleanPath.startsWith('/admin/users')) {
    const userList = [
      {
        id: 'USR-9921',
        display_name: 'Chioma Okonjo',
        full_name: 'Chioma Okonjo',
        email: 'chioma.okonjo@meridiancap.ng',
        phone_number: '+234 803 555 8891',
        bvn: '22198471902',
        nin: '90128471923',
        account_tier: 'tier_3',
        kyc_tier: 3,
        status: 'active',
        is_active: true,
        is_business: true,
        business_name: 'Meridian Capital Partners Ltd',
        rc_number: 'RC-1490218',
        investment_eligible: true,
        created_at: '2026-01-10T11:00:00Z',
        wallets: [
          { currency: 'NGN', balance: 14500000.0, available: 14500000.0 },
          { currency: 'USD', balance: 84200.5, available: 84200.5 },
        ],
        holdings: [
          { symbol: 'MTNN', name: 'MTN Nigeria', shares: 5000, value_ngn: 1225000 },
        ],
      },
      {
        id: 'USR-4810',
        display_name: 'Babajide Adeleke',
        full_name: 'Babajide Adeleke',
        email: 'babajide.adeleke@gmail.com',
        phone_number: '+234 802 111 4455',
        bvn: '22881940192',
        nin: '88129031940',
        account_tier: 'tier_2',
        kyc_tier: 2,
        status: 'active',
        is_active: true,
        is_business: false,
        investment_eligible: true,
        created_at: '2026-02-15T08:30:00Z',
        wallets: [
          { currency: 'NGN', balance: 820000.0, available: 820000.0 },
          { currency: 'USD', balance: 1450.0, available: 1450.0 },
        ],
        holdings: [{ symbol: 'TSLA', name: 'Tesla Inc.', shares: 8.5, value_usd: 1912.5 }],
      },
    ];
    return {
      users: userList,
      items: userList,
      total: userList.length,
    };
  }

  if (cleanPath.startsWith('/admin/staff')) {
    const staffList = [
      {
        id: 'STF-01',
        full_name: 'Aliko Adeleke',
        email: 'aliko.adeleke@apexfinance.internal',
        phone: '+234 803 000 8899',
        department: 'Executive Leadership',
        title: 'Managing Director & Superadmin',
        roles: ['superadmin', 'operations', 'compliance'],
        status: 'active',
        mfa_configured: true,
        mfa_method: 'TOTP Hardware Token',
        last_login_at: new Date(Date.now() - 12 * 60000).toISOString(),
        created_at: '2025-11-01T08:00:00Z',
      },
      {
        id: 'STF-02',
        full_name: 'Fatima Kyari',
        email: 'fatima.kyari@apexfinance.internal',
        phone: '+234 802 334 1122',
        department: 'Compliance & AML',
        title: 'Lead MLRO & Head of Compliance',
        roles: ['compliance'],
        status: 'active',
        mfa_configured: true,
        mfa_method: 'TOTP Authenticator',
        last_login_at: new Date(Date.now() - 25 * 60000).toISOString(),
        created_at: '2025-12-10T09:30:00Z',
      },
      {
        id: 'STF-03',
        full_name: 'Babajide Sanwo',
        email: 'babajide.sanwo@apexfinance.internal',
        phone: '+234 803 998 4411',
        department: 'Operations',
        title: 'Senior Settlement Officer',
        roles: ['operations'],
        status: 'active',
        mfa_configured: true,
        mfa_method: 'WebAuthn Security Key',
        last_login_at: new Date(Date.now() - 40 * 60000).toISOString(),
        created_at: '2026-01-05T10:15:00Z',
      },
      {
        id: 'STF-04',
        full_name: 'Emeka Eze',
        email: 'emeka.eze@apexfinance.internal',
        phone: '+234 805 771 2288',
        department: 'Finance & Treasury',
        title: 'Treasury & Liquidity Manager',
        roles: ['treasury', 'finance'],
        status: 'active',
        mfa_configured: true,
        mfa_method: 'TOTP Authenticator',
        last_login_at: new Date(Date.now() - 65 * 60000).toISOString(),
        created_at: '2026-01-12T11:00:00Z',
      },
      {
        id: 'STF-05',
        full_name: 'Tunde Balogun',
        email: 'tunde.balogun@apexfinance.internal',
        phone: '+234 809 443 8811',
        department: 'Engineering & DevOps',
        title: 'Platform Infrastructure Lead',
        roles: ['engineering'],
        status: 'active',
        mfa_configured: true,
        mfa_method: 'WebAuthn Security Key',
        last_login_at: new Date(Date.now() - 95 * 60000).toISOString(),
        created_at: '2026-01-15T14:20:00Z',
      },
      {
        id: 'STF-06',
        full_name: 'Amina Bello',
        email: 'amina.bello@apexfinance.internal',
        phone: '+234 808 123 9900',
        department: 'Customer Support',
        title: 'Senior Client Support Specialist',
        roles: ['support'],
        status: 'active',
        mfa_configured: true,
        mfa_method: 'TOTP Authenticator',
        last_login_at: new Date(Date.now() - 140 * 60000).toISOString(),
        created_at: '2026-02-01T09:00:00Z',
      },
    ];
    // If requesting specific staff ID
    const parts = cleanPath.split('/');
    if (parts.length >= 4 && parts[3]) {
      const specificId = parts[3];
      const match = staffList.find((s) => s.id.toLowerCase() === specificId.toLowerCase()) || staffList[0];
      return {
        staff: match,
        ...match,
      };
    }

    return {
      staff: staffList,
      items: staffList,
      total: staffList.length,
    };
  }

  // KYC
  if (cleanPath.startsWith('/admin/kyc/dashboard') || cleanPath === '/kyc/status') {
    return {
      status: 'verified',
      kyc_status: 'verified',
      dashboard: { pending_count: 3, approved_count: 142, approved: 142, open_alerts: 1, open_aml_alerts: 1, expiring_soon: 0 },
      tier: { name: 'Tier 3 (Institutional)', daily_limit: 1000000, monthly_limit: 10000000 },
    };
  }

  if (cleanPath.startsWith('/admin/kyc/applications') || cleanPath.startsWith('/kyc/applications')) {
    return {
      applications: [
        { id: 'KYC-APP-101', full_name: 'Chioma Okonjo', tier: 'tier_3', status: 'submitted', reviewer_name: 'Fatima Kyari', submitted_at: new Date(Date.now() - 3600000).toISOString() },
        { id: 'KYC-APP-102', full_name: 'Babajide Sanwo', tier: 'tier_2', status: 'approved', reviewer_name: 'Fatima Kyari', submitted_at: new Date(Date.now() - 7200000).toISOString() },
      ],
      items: [
        { id: 'KYC-APP-101', full_name: 'Chioma Okonjo', tier: 'tier_3', status: 'submitted', reviewer_name: 'Fatima Kyari', submitted_at: new Date(Date.now() - 3600000).toISOString() },
        { id: 'KYC-APP-102', full_name: 'Babajide Sanwo', tier: 'tier_2', status: 'approved', reviewer_name: 'Fatima Kyari', submitted_at: new Date(Date.now() - 7200000).toISOString() },
      ],
      total: 2,
    };
  }

  // Compliance
  if (cleanPath.startsWith('/admin/compliance/aml-alerts')) {
    return {
      alerts: [
        { id: 'AML-3021', rule_name: 'High-Velocity Screening Hit', severity: 'medium', status: 'open', detected_at: new Date().toISOString() },
      ],
      items: [
        { id: 'AML-3021', rule_name: 'High-Velocity Screening Hit', severity: 'medium', status: 'open', detected_at: new Date().toISOString() },
      ],
      total: 1,
    };
  }

  // Disputes
  if (cleanPath.startsWith('/admin/disputes') || cleanPath === '/disputes') {
    return {
      disputes: [
        { id: 'DISP-4402', transaction_id: 'TX-89210', reason: 'delayed_payout', status: 'investigating', created_at: new Date().toISOString() },
      ],
      items: [
        { id: 'DISP-4402', transaction_id: 'TX-89210', reason: 'delayed_payout', status: 'investigating', created_at: new Date().toISOString() },
      ],
      total: 1,
    };
  }

  // Providers & Chains
  if (cleanPath.startsWith('/admin/providers/metrics') || cleanPath.startsWith('/admin/providers/health')) {
    return {
      providers: [
        { id: 'PRV-01', display_name: 'Flutterwave NIP Rail', layer: 'payouts_ngn', status: 'healthy', health_status: 'healthy', average_response_time_ms: 210, success_rate_percent: 99.4 },
        { id: 'PRV-02', display_name: 'DriveWealth Brokerage', layer: 'equities_brokerage', status: 'healthy', health_status: 'healthy', average_response_time_ms: 142, success_rate_percent: 99.9 },
        { id: 'PRV-03', display_name: 'YellowCard Custody', layer: 'crypto_fx', status: 'healthy', health_status: 'healthy', average_response_time_ms: 195, success_rate_percent: 99.7 },
        { id: 'PRV-04', display_name: 'Smile Identity', layer: 'biometrics_kyc', status: 'healthy', health_status: 'healthy', average_response_time_ms: 180, success_rate_percent: 99.5 },
      ],
      items: [
        { id: 'PRV-01', display_name: 'Flutterwave NIP Rail', layer: 'payouts_ngn', status: 'healthy', health_status: 'healthy', average_response_time_ms: 210, success_rate_percent: 99.4 },
        { id: 'PRV-02', display_name: 'DriveWealth Brokerage', layer: 'equities_brokerage', status: 'healthy', health_status: 'healthy', average_response_time_ms: 142, success_rate_percent: 99.9 },
        { id: 'PRV-03', display_name: 'YellowCard Custody', layer: 'crypto_fx', status: 'healthy', health_status: 'healthy', average_response_time_ms: 195, success_rate_percent: 99.7 },
        { id: 'PRV-04', display_name: 'Smile Identity', layer: 'biometrics_kyc', status: 'healthy', health_status: 'healthy', average_response_time_ms: 180, success_rate_percent: 99.5 },
      ],
    };
  }

  if (cleanPath.startsWith('/admin/providers/calls')) {
    return {
      calls: [
        { layer: 'payouts_ngn', provider_name: 'Flutterwave', operation: 'bank_resolve', response_time_ms: 185, success: true, observed_at: new Date().toISOString() },
        { layer: 'equities_brokerage', provider_name: 'DriveWealth', operation: 'order_status', response_time_ms: 130, success: true, observed_at: new Date().toISOString() },
      ],
      items: [],
    };
  }

  if (cleanPath.startsWith('/admin/providers/failovers')) {
    return {
      failovers: [
        { layer: 'payouts_ngn', from_provider_name: 'Flutterwave', to_provider_name: 'Providus Bank', reason_summary: 'Automated circuit reroute on latency spike', correlation_id: 'FLV-88190', occurred_at: new Date().toISOString() },
      ],
      items: [],
    };
  }

  if (cleanPath.startsWith('/admin/chains')) {
    return {
      dashboard: { watched_addresses: 124, confirmed_deposits_24h: 890, pending_confirmations: 2, recent_reorgs: 0 },
      sync_states: [
        { network_code: 'ETH', last_processed_block_height: 20491024, status: 'healthy', last_synced_at: new Date().toISOString() },
        { network_code: 'TRX', last_processed_block_height: 64201948, status: 'healthy', last_synced_at: new Date().toISOString() },
      ],
      reorgs: [],
      events: [],
      items: [],
    };
  }

  // Observability
  if (cleanPath.startsWith('/admin/observability')) {
    return {
      summary: { platform_status: 'healthy', monitored_count: 5, active_errors: 0 },
      services: [
        { service_name: 'Core Exchange Engine', status: 'healthy', last_seen: new Date().toISOString() },
        { service_name: 'Authentication & Session Guard', status: 'healthy', last_seen: new Date().toISOString() },
        { service_name: 'USSD Telco Gateway', status: 'healthy', last_seen: new Date().toISOString() },
        { service_name: 'Payout Settlement Dispatcher', status: 'healthy', last_seen: new Date().toISOString() },
      ],
      errors: [],
      alerts: [],
      items: [],
    };
  }

  // Audit and Activity Logs
  if (cleanPath.startsWith('/admin/audit-logs')) {
    const auditItems = [
      {
        id: 'LOG-99201',
        action_type: 'staff.role_assigned',
        category: 'staff',
        entity_type: 'staff_member',
        entity_id: 'STF-02',
        actor_name: 'Aliko Adeleke',
        actor_role: 'Superadmin',
        actor_type: 'staff',
        ip_address: '10.0.4.12',
        created_at: new Date(Date.now() - 5 * 60000).toISOString(),
        status: 'success',
        payload: { staff: 'Fatima Kyari', role: 'compliance', department: 'Compliance & AML' },
        description: 'Assigned Compliance & MLRO desk authority to Fatima Kyari',
      },
      {
        id: 'LOG-99202',
        action_type: 'payout.force_complete',
        category: 'transactions',
        entity_type: 'transaction',
        entity_id: 'TXN-902184',
        actor_name: 'Babajide Sanwo',
        actor_role: 'Operations Desk',
        actor_type: 'staff',
        ip_address: '10.0.4.18',
        created_at: new Date(Date.now() - 18 * 60000).toISOString(),
        status: 'success',
        payload: { corridor: 'USD/NGN', amount: 5000, recipient: 'Chioma Okonjo', rail: 'Flutterwave NIP' },
        description: 'Manually completed stalled NIP disbursement after banking confirmation',
      },
      {
        id: 'LOG-99203',
        action_type: 'kyc.tier_approved',
        category: 'compliance',
        entity_type: 'customer',
        entity_id: 'USR-9921',
        actor_name: 'Fatima Kyari',
        actor_role: 'Compliance & MLRO',
        actor_type: 'staff',
        ip_address: '10.0.4.19',
        created_at: new Date(Date.now() - 35 * 60000).toISOString(),
        status: 'success',
        payload: { requested_tier: 'tier_3', verified_bvn: true, cac_rc_number: 'RC-1490218' },
        description: 'Approved Institutional Tier 3 verification with CAC registry match',
      },
      {
        id: 'LOG-99204',
        action_type: 'pricing.spread_adjusted',
        category: 'treasury',
        entity_type: 'fx_corridor',
        entity_id: 'COR-USD-NGN',
        actor_name: 'Emeka Eze',
        actor_role: 'Finance & Treasury',
        actor_type: 'staff',
        ip_address: '10.0.4.22',
        created_at: new Date(Date.now() - 65 * 60000).toISOString(),
        status: 'success',
        payload: { corridor: 'USD/NGN', old_spread_bps: 45, new_spread_bps: 38 },
        description: 'Reduced institutional retail markup from 45bps to 38bps',
      },
      {
        id: 'LOG-99205',
        action_type: 'circuit_breaker.trip',
        category: 'security',
        entity_type: 'provider',
        entity_id: 'PRV-01',
        actor_name: 'Tunde Balogun',
        actor_role: 'Engineering & DevOps',
        actor_type: 'staff',
        ip_address: '10.0.4.14',
        created_at: new Date(Date.now() - 110 * 60000).toISOString(),
        status: 'intervened',
        payload: { provider: 'Flutterwave', error_rate: '14.2%', failover_target: 'Providus Direct' },
        description: 'Engaged automatic rail failover after provider latency breached 3000ms',
      },
      {
        id: 'LOG-99206',
        action_type: 'user.password_reset',
        category: 'customer',
        entity_type: 'customer',
        entity_id: 'USR-4810',
        actor_name: 'Babajide Adeleke',
        actor_role: 'Customer',
        actor_type: 'customer',
        ip_address: '105.112.98.24',
        created_at: new Date(Date.now() - 180 * 60000).toISOString(),
        status: 'success',
        payload: { mfa_method: 'TOTP', challenge_verified: true },
        description: 'Self-service credential recovery completed via TOTP authenticator',
      },
      {
        id: 'LOG-99207',
        action_type: 'pii.decrypted',
        category: 'compliance',
        entity_type: 'customer_bvn',
        entity_id: 'USR-9921',
        actor_name: 'Fatima Kyari',
        actor_role: 'Compliance & MLRO',
        actor_type: 'staff',
        ip_address: '10.0.4.19',
        created_at: new Date(Date.now() - 240 * 60000).toISOString(),
        status: 'flagged',
        payload: { reason: 'NIBSS BVN Match Audit', masked: '221****902' },
        description: 'Decrypted masked BVN identity for Tier 3 verification manual review',
      },
      {
        id: 'LOG-99208',
        action_type: 'equities.market_halt',
        category: 'security',
        entity_type: 'security_market',
        entity_id: 'NGX:MTNN',
        actor_name: 'Aliko Adeleke',
        actor_role: 'Superadmin',
        actor_type: 'staff',
        ip_address: '10.0.4.12',
        created_at: new Date(Date.now() - 310 * 60000).toISOString(),
        status: 'intervened',
        payload: { symbol: 'MTNN', market: 'NGX', deviation: '10.4%' },
        description: 'Enacted volatility circuit breaker pause on MTNN trading pair',
      },
    ];
    return {
      logs: auditItems,
      items: auditItems,
      total: auditItems.length,
    };
  }

  // Control Plane & Approvals
  if (cleanPath.startsWith('/admin/control-plane')) {
    return {
      approvals: [
        { id: 'APPR-8901', action_type: 'payout_refund', requested_by: 'Emeka Eze', status: 'pending', created_at: new Date().toISOString() },
      ],
      kill_switches: [],
      circuit_breakers: [],
      items: [],
    };
  }

  // Exchange rates & spreads (stateful mock store for demo/prototype mode)
  const mockRateKey = '__pae_mock_exchange_rates';
  const mockStore = (globalThis as any);
  if (!mockStore[mockRateKey]) {
    const seed = [
      { from: 'USD', to: 'NGN', market: 1650.17 },
      { from: 'GBP', to: 'NGN', market: 2128.71 },
      { from: 'EUR', to: 'NGN', market: 1782.18 },
      { from: 'CAD', to: 'NGN', market: 1188.12 },
      { from: 'USDT', to: 'NGN', market: 1650.17 },
      { from: 'USDC', to: 'NGN', market: 1650.17 },
      { from: 'EUR', to: 'GHS', market: 17.28 },
      { from: 'USD', to: 'KES', market: 129.03 },
      { from: 'USDT', to: 'KES', market: 129.03 },
      { from: 'USD', to: 'ZAR', market: 17.51 },
    ];
    mockStore[mockRateKey] = seed.map((s) => ({
      pair_key: `${s.from}/${s.to}`,
      from_currency: s.from,
      to_currency: s.to,
      market_rate: s.market.toFixed(6),
      override_rate: null,
      override_enabled: false,
      effective_rate: s.market.toFixed(6),
      fx_spread_bps: 50,
      customer_rate: (s.market * (1 - 50 / 10000)).toFixed(6),
      max_deviation_pct: '2.5000',
      source: 'reference',
      reason: '',
      updated_at: null,
    }));
  }
  const mockRates: any[] = mockStore[mockRateKey];

  if (cleanPath === '/admin/rates' && method === 'GET') {
    return { rates: mockRates, timestamp: new Date().toISOString() };
  }
  const rateMatch = cleanPath.match(/^\/admin\/rates\/([A-Za-z0-9]+)\/([A-Za-z0-9]+)$/);
  if (rateMatch) {
    const from = rateMatch[1].toUpperCase();
    const to = rateMatch[2].toUpperCase();
    const pairKey = `${from}/${to}`;
    const payload = (body || {}) as Record<string, any>;
    let existing = mockRates.find((r) => r.pair_key === pairKey);
    if (method === 'PUT') {
      const market = existing ? Number(existing.market_rate) : 1;
      const overrideEnabled = Boolean(payload.override_enabled);
      const overrideRate = payload.override_rate != null && payload.override_rate !== '' ? Number(payload.override_rate) : null;
      const spreadBps = Number(payload.fx_spread_bps ?? existing?.fx_spread_bps ?? 50);
      const maxDev = Number(payload.max_deviation_pct ?? existing?.max_deviation_pct ?? 2.5);
      const effective = overrideEnabled && overrideRate && overrideRate > 0 ? overrideRate : market;
      const updated = {
        pair_key: pairKey,
        from_currency: from,
        to_currency: to,
        market_rate: market.toFixed(6),
        override_rate: overrideRate ? overrideRate.toFixed(6) : null,
        override_enabled: overrideEnabled,
        effective_rate: effective.toFixed(6),
        fx_spread_bps: spreadBps,
        customer_rate: (effective * (1 - spreadBps / 10000)).toFixed(6),
        max_deviation_pct: maxDev.toFixed(4),
        source: overrideEnabled ? 'manual_override' : 'reference',
        reason: String(payload.reason || 'Updated by administrator'),
        updated_at: new Date().toISOString(),
      };
      if (existing) {
        Object.assign(existing, updated);
      } else {
        mockRates.push(updated);
        existing = updated;
      }
      return { rate: existing };
    }
    if (method === 'DELETE') {
      if (existing) {
        const market = Number(existing.market_rate);
        const spreadBps = Number(existing.fx_spread_bps ?? 50);
        existing.override_rate = null;
        existing.override_enabled = false;
        existing.effective_rate = market.toFixed(6);
        existing.customer_rate = (market * (1 - spreadBps / 10000)).toFixed(6);
        existing.source = 'reference';
        existing.reason = String(payload.reason || 'Reverted to live market rate');
        existing.updated_at = new Date().toISOString();
      }
      return { rate: existing };
    }
  }

  const mockCorridorKey = '__pae_mock_corridors';
  if (!mockStore[mockCorridorKey]) {
    mockStore[mockCorridorKey] = [
      { code: 'USD/NGN', source_asset: 'USD', destination_asset: 'NGN', status: 'active', is_active: true },
      { code: 'EUR/GHS', source_asset: 'EUR', destination_asset: 'GHS', status: 'active', is_active: true },
      { code: 'USDT/KES', source_asset: 'USDT', destination_asset: 'KES', status: 'active', is_active: true },
    ];
  }
  if (cleanPath === '/admin/corridors/dashboard' && method === 'GET') {
    return { corridors: mockStore[mockCorridorKey], items: mockStore[mockCorridorKey] };
  }
  if (cleanPath.startsWith('/admin/market-controls/corridors/') && (method === 'PATCH' || method === 'POST')) {
    const code = decodeURIComponent(cleanPath.replace('/admin/market-controls/corridors/', '').replace(/\/toggle$/, ''));
    const active = Boolean((body as any)?.is_active);
    const hit = mockStore[mockCorridorKey].find((c: any) => c.code === code);
    if (hit) {
      hit.is_active = active;
      hit.status = active ? 'active' : 'paused';
    }
    return { code, is_active: active };
  }

  const mockConfigKey = '__pae_mock_config_drafts';
  if (!mockStore[mockConfigKey]) {
    mockStore[mockConfigKey] = [];
  }
  const cfgListMatch = cleanPath.match(/^\/admin\/config\/([^/]+)$/);
  if (cfgListMatch && method === 'GET') {
    const table = cfgListMatch[1];
    return { items: mockStore[mockConfigKey].filter((d: any) => d.config_type === table) };
  }
  const cfgDraftMatch = cleanPath.match(/^\/admin\/config\/([^/]+)\/draft$/);
  if (cfgDraftMatch && method === 'POST') {
    const table = cfgDraftMatch[1];
    const p = (body || {}) as Record<string, any>;
    const draft = {
      id: `DRAFT-${Date.now()}`,
      config_type: table,
      scope_key: p.scope_key || 'global',
      version: p.version || 'v1',
      status: 'draft',
      payload: p.payload || {},
      created_at: new Date().toISOString(),
    };
    mockStore[mockConfigKey].unshift(draft);
    return draft;
  }
  const cfgPromoteMatch = cleanPath.match(/^\/admin\/config\/([^/]+)\/([^/]+)\/promote$/);
  if (cfgPromoteMatch && method === 'POST') {
    const draftId = cfgPromoteMatch[2];
    const hit = mockStore[mockConfigKey].find((d: any) => d.id === draftId);
    if (hit) hit.status = 'promoted';
    return hit || { id: draftId, status: 'promoted' };
  }

  // Wallets, Beneficiaries, Billers, Notifications (Client app)
  if (cleanPath === '/wallets') {
    return {
      wallets: [
        { id: 'WLT-USD-01', currency: 'USD', balance: 14250.00, available: 14250.00, status: 'active' },
        { id: 'WLT-NGN-01', currency: 'NGN', balance: 4850000.00, available: 4850000.00, status: 'active' },
      ],
      items: [
        { id: 'WLT-USD-01', currency: 'USD', balance: 14250.00, available: 14250.00, status: 'active' },
        { id: 'WLT-NGN-01', currency: 'NGN', balance: 4850000.00, available: 4850000.00, status: 'active' },
      ],
    };
  }

  if (cleanPath === '/billers') {
    return {
      billers: [
        { id: 'BIL-01', name: 'DSTV Nigeria', category: 'Cable TV' },
        { id: 'BIL-02', name: 'MTN Airtime & Data', category: 'Telecommunications' },
      ],
      items: [
        { id: 'BIL-01', name: 'DSTV Nigeria', category: 'Cable TV' },
        { id: 'BIL-02', name: 'MTN Airtime & Data', category: 'Telecommunications' },
      ],
    };
  }


  // Generic safe fallback for mutation endpoints
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    return {
      status: 'success',
      message: 'Operation processed successfully',
      approval_id: `APPR-${Math.floor(1000 + Math.random() * 9000)}`,
      success: true,
    };
  }

  // Generic safe fallback for any other GET endpoint
  return { items: [], total: 0 };
}

export async function request<T = any>(path: string, options: RequestOptions = {}, isRetry = false): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  let body: BodyInit | null | undefined;
  if (options.body !== undefined) {
    if (options.body instanceof FormData) {
      body = options.body;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
  }
  const token = getAccessToken();
  if (token && !options.anonymous) headers['Authorization'] = `Bearer ${token}`;

  const m = (options.method || 'GET').toUpperCase();
  if (!headers['Idempotency-Key'] && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) {
    headers['Idempotency-Key'] =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  const baseUrl = getApiBaseUrl();
  const allowMockFallback = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/v1${path}`, {
      method: options.method || 'GET',
      headers,
      body,
      credentials: 'same-origin',
    });
  } catch (err: any) {
    if (allowMockFallback) {
      return resolveDummyFallback(path, options.method || 'GET', options.body) as T;
    }
    throw new ApiError(0, { error: err?.message || 'Network request failed or server unreachable' });
  }

  if (res.status === 204) return null as T;
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data as T;

  if (res.status === 401 && !options.anonymous) {
    if (!isRetry && getRefreshToken()) {
      try {
        await refreshTokens();
        return request<T>(path, options, true);
      } catch {
        handleSessionExpired();
        throw new ApiError(401, data);
      }
    }
    handleSessionExpired();
    throw new ApiError(401, data);
  }

  if (
    res.status === 403 &&
    !options.anonymous &&
    typeof data?.error === 'string' &&
    /superadmin session is too old/i.test(data.error)
  ) {
    handleSessionExpired();
    throw new ApiError(403, data);
  }

  // If endpoint is 404 and mock mode is explicitly enabled, return dummy fallback
  if (res.status === 404 && allowMockFallback) {
    return resolveDummyFallback(path, options.method || 'GET', options.body) as T;
  }

  throw new ApiError(res.status, data);
}

export const api = {
  ApiError,
  getAccessToken,
  setTokens,
  clearTokens,
  request,
  get: <T = any>(p: string, opts?: RequestOptions) => request<T>(p, { ...opts, method: 'GET' }),
  post: <T = any>(p: string, body?: unknown, opts?: RequestOptions) => request<T>(p, { ...opts, method: 'POST', body }),
  put: <T = any>(p: string, body?: unknown, opts?: RequestOptions) => request<T>(p, { ...opts, method: 'PUT', body }),
  patch: <T = any>(p: string, body?: unknown, opts?: RequestOptions) => request<T>(p, { ...opts, method: 'PATCH', body }),
  del: <T = any>(p: string, opts?: RequestOptions) => request<T>(p, { ...opts, method: 'DELETE' }),
  delete: <T = any>(p: string, opts?: RequestOptions) => request<T>(p, { ...opts, method: 'DELETE' }),
  upload: <T = any>(p: string, formData: FormData, opts?: RequestOptions) =>
    request<T>(p, { ...opts, method: 'POST', body: formData }),
};

/* Defensive list extraction: backend returns plain payloads that are sometimes
 * bare arrays, sometimes wrapped ({items:[]|{transactions:[]|{data:[]}}). */
export function listOf<T = any>(data: any, ...keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object') {
    for (const k of keys) {
      const v = (data as any)[k];
      if (Array.isArray(v)) return v as T[];
    }
  }
  return [];
}

/* Defensive unwrapping for objects or lists */
export function unwrapData<T = any>(data: any, ...keys: string[]): T {
  if (data && typeof data === 'object') {
    for (const k of keys) {
      if ((data as any)[k] !== undefined) return (data as any)[k] as T;
    }
  }
  return data as T;
}
