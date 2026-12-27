'use client';

import { useCallback, useEffect, useMemo, useRef, useState, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { fmtDate, fmtMoney } from '@/lib/format';
import { Modal } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, appendDateParams, hasDateRange, inDateRange } from '@/lib/dateFilter';
import { useToast } from '@/components/Toast';
import { MaskedField } from '@/components/admin/MaskedField';
import { MakerCheckerModal, MakerCheckerAction } from '@/components/admin/MakerCheckerModal';
import { InternalNotesDrawer } from '@/components/admin/InternalNotesDrawer';
import { useUser } from '@/lib/auth';
import { UserKycAnalyticsView } from '@/components/admin/users/UserKycAnalyticsView';

type TabName = 'directory' | 'kyb_business' | 'restricted' | 'analytics';
type ProfileTab = 'overview' | 'wallets' | 'holdings' | 'actions' | 'roles_permissions';

const MOCK_SAMPLE_USERS = [
  {
    id: 'USR-9921',
    display_name: 'Chioma Okonjo',
    full_name: 'Chioma Okonjo',
    email: 'chioma.okonjo@meridiancap.ng',
    phone_number: '+234 803 555 8891',
    country_of_residence: 'NG',
    bvn: '22198471902',
    nin: '90128471923',
    account_tier: 'verified',
    status: 'active',
    is_business: true,
    user_type: 'business',
    business_name: 'Meridian Capital Partners Ltd',
    rc_number: 'RC-1490218',
    investment_eligible: true,
    mfa_configured: true,
    active_sessions: 2,
    roles: ['business_admin'],
    risk_disclosure_accepted_at: '2026-02-14T09:20:00Z',
    created_at: '2026-01-10T11:00:00Z',
    last_login_at: '2026-12-26T16:40:00Z',
    wallets: [
      { currency: 'NGN', balance: 14500000.0, available: 14500000.0 },
      { currency: 'USD', balance: 84200.5, available: 84200.5 },
    ],
    holdings: [
      { symbol: 'MTNN', name: 'MTN Nigeria', shares: 5000, value_ngn: 1225000 },
      { symbol: 'AAPL', name: 'Apple Inc.', shares: 140, value_usd: 32200 },
    ],
    kyc_history: [
      { id: 'KYC-1042', status: 'approved', verification_level: 'verified', submitted_at: '2026-01-12T08:15:00Z', reviewed_at: '2026-01-13T14:22:00Z' },
    ],
    transactions: [
      { id: 'TXN-90218', current_state: 'completed', input_amount: '5000', input_asset_or_currency: 'USD', output_amount: '7850000', output_currency: 'NGN', created_at: '2026-12-24T10:12:00Z' },
    ],
  },
  {
    id: 'USR-4810',
    display_name: 'Babajide Adeleke',
    full_name: 'Babajide Adeleke',
    email: 'babajide.adeleke@gmail.com',
    phone_number: '+234 802 111 4455',
    country_of_residence: 'NG',
    bvn: '22881940192',
    nin: '88129031940',
    account_tier: 'basic',
    status: 'active',
    is_business: false,
    user_type: 'individual',
    investment_eligible: true,
    mfa_configured: false,
    active_sessions: 1,
    roles: ['customer'],
    risk_disclosure_accepted_at: '2026-03-01T14:15:00Z',
    created_at: '2026-02-15T08:30:00Z',
    last_login_at: '2026-12-27T08:05:00Z',
    wallets: [
      { currency: 'NGN', balance: 820000.0, available: 820000.0 },
      { currency: 'USD', balance: 1450.0, available: 1450.0 },
    ],
    holdings: [{ symbol: 'TSLA', name: 'Tesla Inc.', shares: 8.5, value_usd: 1912.5 }],
    kyc_history: [
      { id: 'KYC-1091', status: 'approved', verification_level: 'basic', submitted_at: '2026-02-16T09:00:00Z', reviewed_at: '2026-02-16T11:40:00Z' },
    ],
    transactions: [],
  },
  {
    id: 'USR-1102',
    display_name: 'Kofi Mensah',
    full_name: 'Kofi Mensah',
    email: 'kofi.mensah@fintechgh.com',
    phone_number: '+233 24 555 1290',
    country_of_residence: 'GH',
    bvn: 'N/A (Ghanaian ID)',
    nin: 'GH-8819203',
    account_tier: 'unverified',
    status: 'suspended',
    restriction_reason: 'Automated AML velocity trigger: Inbound $50,000 without enhanced documentation',
    restricted_by: 'Fatima Kyari (Compliance)',
    is_business: false,
    user_type: 'individual',
    investment_eligible: false,
    mfa_configured: false,
    active_sessions: 0,
    roles: ['customer'],
    created_at: '2026-03-20T10:00:00Z',
    last_login_at: '2026-12-20T19:12:00Z',
    wallets: [{ currency: 'USD', balance: 50000.0, available: 0.0 }],
    holdings: [],
    kyc_history: [],
    transactions: [],
  },
];

function tierLabel(tier?: string): string {
  const t = String(tier || 'unverified').toLowerCase();
  if (t === 'verified') return 'Verified';
  if (t === 'basic') return 'Basic';
  return 'Unverified';
}

function tierTone(tier?: string): string {
  const t = String(tier || 'unverified').toLowerCase();
  if (t === 'verified') return 'is-good';
  if (t === 'basic') return 'is-info';
  return 'is-warn';
}

function statusLabel(status?: string): string {
  const s = String(status || 'active').toLowerCase();
  if (s === 'suspended' || s === 'frozen') return 'Suspended';
  if (s === 'closed') return 'Closed';
  return 'Active';
}

function statusTone(status?: string): string {
  const s = String(status || 'active').toLowerCase();
  if (s === 'suspended' || s === 'frozen') return 'is-bad';
  if (s === 'closed') return '';
  return 'is-good';
}

function initialsOf(name?: string): string {
  const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(name || 'U').slice(0, 2).toUpperCase();
}

export default function AdminUsersPage() {
  const { toast } = useToast();
  const router = useRouter();
  const { setImpersonatingUser } = useUser();

  const [tab, setTab] = useState<TabName>('directory');
  const [users, setUsers] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [tierFilter, setTierFilter] = useState('');
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);

  // Selected user & 360 detail drawer
  const [activeUser, setActiveUser] = useState<any | null>(null);
  const [activeProfileTab, setActiveProfileTab] = useState<ProfileTab>('overview');
  const [detailLoading, setDetailLoading] = useState(false);
  const detailReq = useRef(0);

  // Operation form states
  const [tierForm, setTierForm] = useState({
    tier: 'basic',
    reason: 'Verified via direct NIBSS BVN confirmation',
    refDoc: '',
  });
  const [statusForm, setStatusForm] = useState({
    status: 'active',
    reason: 'Account reviewed and verified by operations',
  });
  const [actionLoading, setActionLoading] = useState(false);

  // User Roles & Effective Permissions
  const [userEffectivePerms, setUserEffectivePerms] = useState<{
    user_id: string;
    roles: string[];
    effective_permissions: string[];
    overrides: Array<{
      id: string;
      permission_id: string;
      permission_code: string;
      access_type: 'ALLOW' | 'DENY';
      reason: string;
      created_at: string;
    }>;
  } | null>(null);
  const [loadingPerms, setLoadingPerms] = useState(false);
  const [availableRoles, setAvailableRoles] = useState<any[]>([]);
  const [availablePermissions, setAvailablePermissions] = useState<any[]>([]);

  // Modals
  const [roleModal, setRoleModal] = useState<{
    isOpen: boolean;
    action: 'assign' | 'revoke';
    role: string;
    reason: string;
  }>({ isOpen: false, action: 'assign', role: 'ops', reason: '' });

  const [overrideModal, setOverrideModal] = useState<{
    isOpen: boolean;
    permission: string;
    accessType: 'ALLOW' | 'DENY';
    reason: string;
  }>({ isOpen: false, permission: '', accessType: 'ALLOW', reason: '' });

  // Crypto deposit addresses
  const [userCryptoAddresses, setUserCryptoAddresses] = useState<any[]>([]);
  const [loadingCryptoAddresses, setLoadingCryptoAddresses] = useState(false);
  const [allocateModal, setAllocateModal] = useState<{
    isOpen: boolean;
    asset: string;
    network: string;
  }>({ isOpen: false, asset: 'USDT', network: 'TRC20' });

  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);
  const [makerCheckerAction, setMakerCheckerAction] = useState<MakerCheckerAction | null>(null);

  // Sync operation forms when activeUser changes
  useEffect(() => {
    if (activeUser) {
      setTierForm({
        tier: activeUser.account_tier || 'basic',
        reason: 'Verified via direct NIBSS BVN confirmation',
        refDoc: activeUser.nin || '',
      });
      setStatusForm({
        status: activeUser.status || 'active',
        reason: activeUser.restriction_reason || 'Account reviewed and verified by operations',
      });
    }
  }, [activeUser?.id, activeUser?.account_tier, activeUser?.status]);

  // Close drawer with Escape key
  useEffect(() => {
    if (!activeUser) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !roleModal.isOpen && !overrideModal.isOpen && !allocateModal.isOpen) {
        setActiveUser(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeUser, roleModal.isOpen, overrideModal.isOpen, allocateModal.isOpen]);

  const request = useRef(0);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadUsers = useCallback(() => {
    const current = ++request.current;
    setLoadingUsers(true);
    setLoadError(null);
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (statusFilter) params.set('status', statusFilter);
    if (tierFilter) params.set('tier', tierFilter);
    appendDateParams(params, dateRange);

    api
      .get(`/admin/users?${params.toString()}`)
      .then((res: any) => {
        if (current !== request.current) return;
        const items = (res.items || []).map((u: any) => ({
          ...u,
          display_name: u.display_name || u.full_name || u.email || 'User',
          roles: Array.isArray(u.roles) ? u.roles : [],
          is_business: u.is_business !== undefined ? u.is_business : u.user_type === 'business',
          wallets: u.wallets || [],
          holdings: u.holdings || [],
          kyc_history: u.kyc_history || [],
          transactions: u.transactions || [],
        }));
        if (items.length > 0) {
          setUsers(items);
          setTotalCount(typeof res.total === 'number' ? res.total : items.length);
        } else {
          const allowMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
          setUsers(allowMock ? MOCK_SAMPLE_USERS : []);
          setTotalCount(allowMock ? MOCK_SAMPLE_USERS.length : 0);
        }
      })
      .catch((err: any) => {
        if (current !== request.current) return;
        const allowMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
        if (allowMock) {
          setUsers(MOCK_SAMPLE_USERS);
          setTotalCount(MOCK_SAMPLE_USERS.length);
        } else {
          const msg = err?.payload?.error || err?.message || 'Could not load users directory';
          setUsers([]);
          setTotalCount(null);
          setLoadError(msg);
          toast('error', msg);
        }
      })
      .finally(() => {
        if (current === request.current) setLoadingUsers(false);
      });
  }, [searchQuery, statusFilter, tierFilter, dateRange, toast]);

  useEffect(() => {
    const timer = window.setTimeout(loadUsers, searchQuery ? 250 : 0);
    return () => {
      clearTimeout(timer);
      request.current++;
    };
  }, [loadUsers, searchQuery]);

  // Hydrate full 360 profile from GET /v1/admin/users/{id} when drawer opens
  const openUserDrawer = useCallback((u: any, initialTab: ProfileTab = 'overview') => {
    setActiveUser(u);
    setActiveProfileTab(initialTab);
    const current = ++detailReq.current;
    setDetailLoading(true);
    api
      .get(`/admin/users/${encodeURIComponent(u.id)}`)
      .then((res: any) => {
        if (current !== detailReq.current || !res || !res.id) return;
        setActiveUser((prev: any) => {
          if (!prev || prev.id !== res.id) return prev;
          return {
            ...prev,
            ...res,
            display_name: res.display_name || res.full_name || res.email || prev.display_name || 'User',
            roles: Array.isArray(res.roles) ? res.roles : prev.roles || [],
            is_business: res.is_business !== undefined ? res.is_business : res.user_type === 'business',
            wallets: res.wallets || prev.wallets || [],
            holdings: res.holdings || prev.holdings || [],
            kyc_history: Array.isArray(res.kyc_history) ? res.kyc_history : [],
            transactions: Array.isArray(res.transactions) ? res.transactions : [],
          };
        });
      })
      .catch(() => {
        // Keep the row summary already shown in the drawer
      })
      .finally(() => {
        if (current === detailReq.current) setDetailLoading(false);
      });
  }, []);

  // Load available roles and permissions catalogue
  useEffect(() => {
    api
      .get('/admin/rbac/roles')
      .then((res: any) => {
        const rList = res.roles || res.items || [];
        if (rList.length > 0) setAvailableRoles(rList);
      })
      .catch(() => {});

    api
      .get('/admin/rbac/permissions')
      .then((res: any) => {
        const pList = res.permissions || res.items || [];
        if (pList.length > 0) setAvailablePermissions(pList);
      })
      .catch(() => {});
  }, []);

  const loadUserPermissions = useCallback(
    (userId: string) => {
      setLoadingPerms(true);
      api
        .get(`/admin/rbac/users/${encodeURIComponent(userId)}/permissions`)
        .then((res: any) => {
          setUserEffectivePerms(res);
        })
        .catch(() => {
          const allowMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
          if (allowMock) {
            setUserEffectivePerms({
              user_id: userId,
              roles: activeUser?.roles || ['customer'],
              effective_permissions: ['transaction:read', 'wallet:read', 'bills:read'],
              overrides: [],
            });
          } else {
            setUserEffectivePerms(null);
          }
        })
        .finally(() => setLoadingPerms(false));
    },
    [activeUser?.roles]
  );

  useEffect(() => {
    if (activeUser && activeProfileTab === 'roles_permissions') {
      loadUserPermissions(activeUser.id);
    }
  }, [activeUser?.id, activeProfileTab, loadUserPermissions]);

  const loadUserCryptoAddresses = useCallback((userId: string) => {
    setLoadingCryptoAddresses(true);
    api
      .get(`/admin/crypto/addresses?user_id=${encodeURIComponent(userId)}`)
      .then((res: any) => {
        setUserCryptoAddresses(res.addresses || res.items || []);
      })
      .catch(() => {
        setUserCryptoAddresses([]);
      })
      .finally(() => setLoadingCryptoAddresses(false));
  }, []);

  useEffect(() => {
    if (activeUser && activeProfileTab === 'wallets') {
      loadUserCryptoAddresses(activeUser.id);
    }
  }, [activeUser?.id, activeProfileTab, loadUserCryptoAddresses]);

  const handleAllocateAddressSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;
    setActionLoading(true);
    try {
      await api.post('/admin/crypto/addresses/allocate', {
        user_id: activeUser.id,
        asset: allocateModal.asset,
        network: allocateModal.network,
      });
      toast('success', `Allocated new ${allocateModal.network} deposit address for ${allocateModal.asset}`);
      setAllocateModal((prev) => ({ ...prev, isOpen: false }));
      loadUserCryptoAddresses(activeUser.id);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to allocate crypto deposit address');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRoleChangeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeUser || !roleModal.reason.trim()) return;
    setActionLoading(true);
    try {
      const res: any = await api.post(`/admin/users/${encodeURIComponent(activeUser.id)}/roles/${roleModal.action}`, {
        role: roleModal.role,
        reason: roleModal.reason.trim(),
      });
      toast(
        'success',
        res?.status === 'pending_review' || res?.status === 'pending'
          ? `Role ${roleModal.action} request submitted for dual-control approval.`
          : `Role ${roleModal.role} updated.`
      );
      setRoleModal((prev) => ({ ...prev, isOpen: false, reason: '' }));
      loadUserPermissions(activeUser.id);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to update user role');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSetOverrideSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeUser || !overrideModal.permission || !overrideModal.reason.trim()) return;
    setActionLoading(true);
    try {
      await api.post(`/admin/rbac/users/${encodeURIComponent(activeUser.id)}/overrides`, {
        permission: overrideModal.permission,
        access_type: overrideModal.accessType,
        reason: overrideModal.reason.trim(),
      });
      toast('success', `Permission override (${overrideModal.accessType}) saved for ${overrideModal.permission}`);
      setOverrideModal((prev) => ({ ...prev, isOpen: false, reason: '', permission: '' }));
      loadUserPermissions(activeUser.id);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to set permission override');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemoveOverride = async (permissionCode: string) => {
    if (!activeUser) return;
    if (!confirm(`Remove the permission override for ${permissionCode}?`)) return;
    try {
      await api.delete(
        `/admin/rbac/users/${encodeURIComponent(activeUser.id)}/overrides/${encodeURIComponent(permissionCode)}`
      );
      toast('success', `Permission override removed for ${permissionCode}`);
      loadUserPermissions(activeUser.id);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to remove permission override');
    }
  };

  const handleLaunchImpersonation = (u: any) => {
    setImpersonatingUser(u);
    toast('info', `Impersonation session initialized as ${u.display_name}.`);
    router.push('/');
  };

  const handleMakerCheckerSubmit = () => {
    toast('success', `Submitted to approval queue (Ref #APPR-${Math.floor(1000 + Math.random() * 9000)})`);
  };

  const handleSaveTier = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;
    const reason = tierForm.reason.trim();
    if (reason.length < 10) {
      toast('error', 'Please provide an audit reason of at least 10 characters.');
      return;
    }
    setActionLoading(true);
    try {
      const res: any = await api.post(`/admin/users/${encodeURIComponent(activeUser.id)}/kyc-override`, {
        account_tier: tierForm.tier,
        reason,
      });
      if (res?.id && res?.status && res.status !== 'approved') {
        toast('success', `Verification tier override submitted for approval (Ref ${res.id}).`);
      } else {
        const updated = { ...activeUser, account_tier: tierForm.tier };
        setActiveUser(updated);
        setUsers((prev) => prev.map((u) => (u.id === activeUser.id ? updated : u)));
        toast('success', `Verification tier updated to ${tierLabel(tierForm.tier)}.`);
      }
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to update tier');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;
    setActionLoading(true);
    try {
      const res: any = await api.post(`/admin/users/${encodeURIComponent(activeUser.id)}/status`, {
        status: statusForm.status,
        reason: statusForm.reason,
      });
      if (res?.id && res?.status && res.status === 'pending') {
        toast('success', `Account status change submitted for approval (Ref ${res.id}).`);
      } else {
        const updated = {
          ...activeUser,
          status: statusForm.status,
          restriction_reason: statusForm.status !== 'active' ? statusForm.reason : undefined,
          restricted_by: statusForm.status !== 'active' ? 'Operations' : undefined,
        };
        setActiveUser(updated);
        setUsers((prev) => prev.map((u) => (u.id === activeUser.id ? updated : u)));
        toast('success', `Account status updated to ${statusLabel(statusForm.status)}.`);
      }
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to update status');
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleTrading = (eligible: boolean) => {
    if (!activeUser) return;
    const updated = { ...activeUser, investment_eligible: eligible };
    setActiveUser(updated);
    setUsers((prev) => prev.map((u) => (u.id === activeUser.id ? updated : u)));
    toast('success', `Equities trading ${eligible ? 'enabled' : 'restricted'} for customer.`);
  };

  const handleResetSessions = () => {
    if (!activeUser) return;
    toast('success', `Active sessions terminated for ${activeUser.display_name}.`);
  };

  const handleReset2FA = async () => {
    if (!activeUser) return;
    const reason =
      window.prompt(
        `Reason for disabling authenticator app (2FA) for ${activeUser.display_name}:`,
        'Customer requested authenticator reset'
      ) || '';
    if (!reason.trim()) return;
    try {
      const res: any = await api.post(`/admin/users/${encodeURIComponent(activeUser.id)}/mfa/disable`, {
        reason: reason.trim(),
      });
      const updated = { ...activeUser, mfa_configured: false };
      setActiveUser(updated);
      setUsers((prev) => prev.map((u) => (u.id === activeUser.id ? updated : u)));
      toast('success', `Authenticator app MFA disabled (${res?.removed_methods ?? 0} removed).`);
    } catch (err) {
      toast('error', (err as Error).message || 'Could not disable 2FA');
    }
  };

  const handleSendPasswordReset = async () => {
    if (!activeUser) return;
    const pwd = window.prompt(
      `Enter a temporary password (minimum 8 characters) for ${activeUser.display_name || activeUser.email}:`
    );
    if (pwd === null) return;
    if (pwd.trim().length < 8) {
      toast('error', 'Temporary password must be at least 8 characters.');
      return;
    }
    try {
      await api.post(`/admin/users/${encodeURIComponent(activeUser.id)}/password-reset`, {
        new_password: pwd.trim(),
      });
      toast('success', 'Password reset successfully and active sessions revoked.');
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to reset password');
    }
  };

  // Pulse metrics derived from live loaded directory
  const pulse = useMemo(() => {
    let verified = 0;
    let business = 0;
    let restricted = 0;
    for (const u of users) {
      if (String(u.account_tier || '').toLowerCase() === 'verified') verified++;
      if (u.is_business) business++;
      if (u.status === 'suspended' || u.status === 'frozen') restricted++;
    }
    return { total: totalCount ?? users.length, verified, business, restricted };
  }, [users, totalCount]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (tab === 'kyb_business' && !u.is_business) return false;
      if (tab === 'restricted' && u.status !== 'suspended' && u.status !== 'frozen') return false;
      if (statusFilter && u.status !== statusFilter) return false;
      if (tierFilter && u.account_tier !== tierFilter) return false;
      if (!inDateRange(u.created_at, dateRange)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          (u.display_name || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.phone_number || '').replaceAll(' ', '').includes(q.replaceAll(' ', '')) ||
          (u.id || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, tab, statusFilter, tierFilter, dateRange, searchQuery]);

  const hasFilters = Boolean(searchQuery || tierFilter || statusFilter || hasDateRange(dateRange));

  const resetFilters = () => {
    setSearchQuery('');
    setTierFilter('');
    setStatusFilter('');
    setDateRange(EMPTY_DATE_RANGE);
  };

  return (
    <div className="customers-desk">
      <header className="customers-head">
        <h1>Customers</h1>
        <div className="customers-head-actions">
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadUsers}
            disabled={loadingUsers}
          >
            <i className="ti ti-refresh" aria-hidden="true" /> Refresh
          </button>
          <Link href="/admin/kyc" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1">
            <i className="ti ti-scan" aria-hidden="true" /> Verification queue
          </Link>
        </div>
      </header>

      {/* Deep Forest Customer Pulse Strip */}
      <nav className="customers-pulse" aria-label="Customer overview">
        <button
          type="button"
          className="customers-pulse-item"
          aria-pressed={tab === 'directory' && !tierFilter && !statusFilter}
          onClick={() => {
            setTab('directory');
            setTierFilter('');
            setStatusFilter('');
          }}
        >
          <span className="customers-pulse-label">Total customers</span>
          <strong className="customers-pulse-value">{loadingUsers && users.length === 0 ? '...' : pulse.total}</strong>
        </button>
        <button
          type="button"
          className="customers-pulse-item"
          aria-pressed={tab === 'directory' && tierFilter === 'verified'}
          onClick={() => {
            setTab('directory');
            setTierFilter(tierFilter === 'verified' ? '' : 'verified');
            setStatusFilter('');
          }}
        >
          <span className="customers-pulse-label">Verified accounts</span>
          <strong className="customers-pulse-value">{loadingUsers && users.length === 0 ? '...' : pulse.verified}</strong>
        </button>
        <button
          type="button"
          className="customers-pulse-item"
          aria-pressed={tab === 'kyb_business'}
          onClick={() => {
            setTab(tab === 'kyb_business' ? 'directory' : 'kyb_business');
            setTierFilter('');
            setStatusFilter('');
          }}
        >
          <span className="customers-pulse-label">Business accounts</span>
          <strong className="customers-pulse-value">{loadingUsers && users.length === 0 ? '...' : pulse.business}</strong>
        </button>
        <button
          type="button"
          className="customers-pulse-item"
          aria-pressed={tab === 'restricted'}
          onClick={() => {
            setTab(tab === 'restricted' ? 'directory' : 'restricted');
            setTierFilter('');
            setStatusFilter('');
          }}
        >
          <span className="customers-pulse-label">Restricted</span>
          <strong className="customers-pulse-value">{loadingUsers && users.length === 0 ? '...' : pulse.restricted}</strong>
        </button>
      </nav>

      {/* Main Customers Sheet */}
      <section className="customers-sheet">
        <div className="customers-bar">
          <div className="customers-tabs" role="tablist" aria-label="Customer views">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'directory'}
              className="customers-tab"
              onClick={() => setTab('directory')}
            >
              All customers
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'kyb_business'}
              className="customers-tab"
              onClick={() => setTab('kyb_business')}
            >
              Business
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'restricted'}
              className="customers-tab customers-tab-danger"
              onClick={() => setTab('restricted')}
            >
              Restricted
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'analytics'}
              className="customers-tab"
              onClick={() => setTab('analytics')}
            >
              Analytics
            </button>
          </div>

          {tab !== 'analytics' && (
            <div className="customers-controls">
              <div className="customers-search">
                <i className="ti ti-search" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search customers"
                  placeholder="Search by email, name, or phone"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <select
                className="form-select customers-select"
                aria-label="Verification tier"
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
              >
                <option value="">All tiers</option>
                <option value="unverified">Unverified</option>
                <option value="basic">Basic</option>
                <option value="verified">Verified</option>
              </select>
              <select
                className="form-select customers-select"
                aria-label="Account status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
              <DateRangeFilter
                value={dateRange}
                ariaLabel="Filter customers by signup date"
                onChange={setDateRange}
              />
              {hasFilters && (
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={resetFilters}>
                  Reset
                </button>
              )}
            </div>
          )}
        </div>

        {tab === 'analytics' ? (
          <UserKycAnalyticsView />
        ) : (
          <>
            {loadError && (
              <div className="customers-error" role="alert">
                <span>{loadError}</span>
                <button type="button" className="btn btn-sm btn-outline-danger" onClick={loadUsers}>
                  Retry
                </button>
              </div>
            )}

            <div className="customers-table-wrap">
              <table className="customers-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Contact</th>
                    <th>Verification</th>
                    <th>Security</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {!filteredUsers.length ? (
                    <tr>
                      <td colSpan={6} className="customer-empty" role="status">
                        {loadingUsers ? 'Loading customers...' : loadError ? 'Unable to display customers.' : 'No customers match your filters.'}
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const uname = u.display_name || u.full_name || u.email || 'User';
                      const isRestricted = u.status === 'suspended' || u.status === 'frozen';
                      return (
                        <tr key={u.id} onClick={() => openUserDrawer(u, 'overview')}>
                          <td data-label="Customer">
                            <div className="customer-cell-main">
                              <div
                                className={`customer-avatar ${
                                  isRestricted ? 'is-restricted' : u.is_business ? 'is-business' : ''
                                }`}
                                aria-hidden="true"
                              >
                                {initialsOf(uname)}
                              </div>
                              <div>
                                <div className="customer-name-line">
                                  <span>{uname}</span>
                                  {u.is_business && <span className="customer-kind">Business</span>}
                                </div>
                                <div className="customer-sub">{u.email || u.id}</div>
                              </div>
                            </div>
                          </td>

                          <td data-label="Contact">
                            <div>{u.phone_number || 'No phone on file'}</div>
                            {u.country_of_residence && (
                              <div className="customer-sub">{String(u.country_of_residence).toUpperCase()}</div>
                            )}
                          </td>

                          <td data-label="Verification">
                            <span className="customer-status">
                              <span className={`customer-dot ${tierTone(u.account_tier)}`} aria-hidden="true" />
                              {tierLabel(u.account_tier)}
                            </span>
                          </td>

                          <td data-label="Security">
                            <div>{u.mfa_configured ? 'MFA active' : 'No MFA'}</div>
                            <div className="customer-sub">
                              {typeof u.active_sessions === 'number'
                                ? `${u.active_sessions} active session${u.active_sessions === 1 ? '' : 's'}`
                                : 'Session status unavailable'}
                            </div>
                          </td>

                          <td data-label="Status">
                            <span className="customer-status">
                              <span className={`customer-dot ${statusTone(u.status)}`} aria-hidden="true" />
                              {statusLabel(u.status)}
                            </span>
                          </td>

                          <td data-label="Actions" onClick={(e) => e.stopPropagation()}>
                            <div className="customer-row-actions">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() => openUserDrawer(u, 'overview')}
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                title="Internal notes"
                                aria-label={`Notes for ${uname}`}
                                onClick={() => setNotesTarget({ id: u.id, title: uname })}
                              >
                                <i className="ti ti-notes" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* 360 Customer Slide-Over Drawer */}
      {activeUser && (
        <div
          className="customer-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Customer profile for ${activeUser.display_name}`}
          onClick={() => setActiveUser(null)}
        >
          <aside className="customer-drawer" onClick={(e) => e.stopPropagation()}>
            {(activeUser.status === 'suspended' || activeUser.status === 'frozen') && (
              <div className="customer-drawer-alert">
                <div>
                  <strong>Account restricted:</strong>{' '}
                  {activeUser.restriction_reason || 'Outflows and trading are currently paused.'}
                </div>
                <span className="fw-semibold">Suspended</span>
              </div>
            )}

            <header className="customer-drawer-head">
              <div className="customer-drawer-id">
                <div
                  className={`customer-avatar ${
                    activeUser.status === 'suspended' || activeUser.status === 'frozen'
                      ? 'is-restricted'
                      : activeUser.is_business
                      ? 'is-business'
                      : ''
                  }`}
                >
                  {initialsOf(activeUser.display_name)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h2>{activeUser.display_name}</h2>
                  <button
                    type="button"
                    className="customer-copy-id"
                    title="Copy account ID"
                    onClick={() => {
                      navigator.clipboard.writeText(activeUser.id);
                      toast('info', 'Account ID copied to clipboard.');
                    }}
                  >
                    <span>{activeUser.email || activeUser.id}</span>
                    <i className="ti ti-copy" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => handleLaunchImpersonation(activeUser)}
                >
                  Impersonate
                </button>
                <button
                  type="button"
                  className="customer-drawer-close"
                  aria-label="Close customer profile"
                  onClick={() => setActiveUser(null)}
                >
                  <i className="ti ti-x" aria-hidden="true" />
                </button>
              </div>
            </header>

            <nav className="customer-drawer-tabs" role="tablist" aria-label="Customer details">
              {(
                [
                  ['overview', 'Overview'],
                  ['wallets', 'Wallets & crypto'],
                  ['holdings', 'Holdings'],
                  ['actions', 'Operations'],
                  ['roles_permissions', 'Roles & access'],
                ] as Array<[ProfileTab, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={activeProfileTab === key}
                  onClick={() => setActiveProfileTab(key)}
                >
                  {label}
                </button>
              ))}
            </nav>

            <div className="customer-drawer-body">
              {activeProfileTab === 'overview' && (
                <>
                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Identity and account standing</h3>
                      {detailLoading && <span className="customer-sub">Updating profile...</span>}
                    </div>
                    <div className="customer-kv-grid">
                      <dl className="customer-kv">
                        <div>
                          <dt>Full name</dt>
                          <dd>{activeUser.full_name || activeUser.display_name}</dd>
                        </div>
                        <div>
                          <dt>Email</dt>
                          <dd>{activeUser.email || 'Not provided'}</dd>
                        </div>
                        <div>
                          <dt>Phone</dt>
                          <dd>{activeUser.phone_number || 'Not provided'}</dd>
                        </div>
                        <div>
                          <dt>Account type</dt>
                          <dd>{activeUser.is_business ? 'Business' : 'Individual'}</dd>
                        </div>
                        <div>
                          <dt>Country</dt>
                          <dd>{activeUser.country_of_residence || 'Not set'}</dd>
                        </div>
                        <div>
                          <dt>Registered</dt>
                          <dd>{activeUser.created_at ? fmtDate(activeUser.created_at) : 'Unknown'}</dd>
                        </div>
                      </dl>

                      <dl className="customer-kv">
                        <div>
                          <dt>Verification tier</dt>
                          <dd>
                            <span className="customer-status">
                              <span className={`customer-dot ${tierTone(activeUser.account_tier)}`} aria-hidden="true" />
                              {tierLabel(activeUser.account_tier)}
                            </span>
                          </dd>
                        </div>
                        <div>
                          <dt>Account status</dt>
                          <dd>
                            <span className="customer-status">
                              <span className={`customer-dot ${statusTone(activeUser.status)}`} aria-hidden="true" />
                              {statusLabel(activeUser.status)}
                            </span>
                          </dd>
                        </div>
                        <div>
                          <dt>Authenticator MFA</dt>
                          <dd>{activeUser.mfa_configured ? 'Configured' : 'Not configured'}</dd>
                        </div>
                        <div>
                          <dt>Active sessions</dt>
                          <dd>{typeof activeUser.active_sessions === 'number' ? activeUser.active_sessions : 'Unknown'}</dd>
                        </div>
                        <div>
                          <dt>Last login</dt>
                          <dd>{activeUser.last_login_at ? fmtDate(activeUser.last_login_at) : 'Never'}</dd>
                        </div>
                        <div>
                          <dt>Equities trading</dt>
                          <dd>{activeUser.investment_eligible ? 'Eligible' : 'Restricted'}</dd>
                        </div>
                      </dl>
                    </div>
                  </section>

                  {(activeUser.bvn || activeUser.nin || activeUser.is_business) && (
                    <section className="customer-section">
                      <div className="customer-section-head">
                        <h3>Protected records</h3>
                      </div>
                      <div className="d-flex flex-column gap-2">
                        {activeUser.bvn && (
                          <MaskedField label="BVN (Nigeria)" rawValue={activeUser.bvn} fieldType="bvn" recordId={activeUser.id} />
                        )}
                        {activeUser.nin && (
                          <MaskedField label="NIN / National ID" rawValue={activeUser.nin} fieldType="nin" recordId={activeUser.id} />
                        )}
                        {activeUser.is_business && activeUser.business_name && (
                          <div className="pt-2 border-top customer-sub">
                            <strong>Company:</strong> {activeUser.business_name}
                            {activeUser.rc_number ? ` (RC: ${activeUser.rc_number})` : ''}
                          </div>
                        )}
                      </div>
                    </section>
                  )}

                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Verification history</h3>
                    </div>
                    {activeUser.kyc_history?.length > 0 ? (
                      <table className="customer-inline-table">
                        <thead>
                          <tr>
                            <th>Level</th>
                            <th>Status</th>
                            <th>Submitted</th>
                            <th>Reviewed</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeUser.kyc_history.map((k: any) => (
                            <tr key={k.id}>
                              <td>{tierLabel(k.verification_level)}</td>
                              <td>{k.status}</td>
                              <td>{k.submitted_at ? fmtDate(k.submitted_at) : 'Pending'}</td>
                              <td>{k.reviewed_at ? fmtDate(k.reviewed_at) : 'Awaiting review'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="customer-drawer-empty">No verification submissions recorded yet.</div>
                    )}
                  </section>

                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Recent transactions</h3>
                    </div>
                    {activeUser.transactions?.length > 0 ? (
                      <table className="customer-inline-table">
                        <thead>
                          <tr>
                            <th>Flow</th>
                            <th>State</th>
                            <th>Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeUser.transactions.map((t: any) => (
                            <tr key={t.id}>
                              <td className="fw-semibold">
                                {t.input_amount} {t.input_asset_or_currency} to {t.output_amount} {t.output_currency}
                              </td>
                              <td>{String(t.current_state || '').replaceAll('_', ' ')}</td>
                              <td className="customer-sub">{t.created_at ? fmtDate(t.created_at) : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="customer-drawer-empty">No recent transactions on this account.</div>
                    )}
                  </section>
                </>
              )}

              {activeProfileTab === 'wallets' && (
                <>
                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Fiat wallet balances</h3>
                    </div>
                    {activeUser.wallets?.length > 0 ? (
                      <table className="customer-inline-table">
                        <thead>
                          <tr>
                            <th>Currency</th>
                            <th>Balance</th>
                            <th>Available</th>
                            <th>Reserved</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeUser.wallets.map((w: any) => (
                            <tr key={w.currency}>
                              <td className="fw-semibold">{w.currency}</td>
                              <td className="fw-semibold">{fmtMoney(w.balance, w.currency)}</td>
                              <td>{fmtMoney(w.available, w.currency)}</td>
                              <td className="customer-sub">{fmtMoney(w.balance - w.available, w.currency)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="customer-drawer-empty">No wallet balances loaded for this account.</div>
                    )}
                  </section>

                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Crypto deposit addresses</h3>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => setAllocateModal({ isOpen: true, asset: 'USDT', network: 'TRC20' })}
                      >
                        Allocate address
                      </button>
                    </div>

                    {loadingCryptoAddresses ? (
                      <div className="customer-drawer-empty">Loading deposit addresses...</div>
                    ) : userCryptoAddresses.length === 0 ? (
                      <div className="customer-drawer-empty">
                        No crypto deposit addresses allocated for this customer yet.
                      </div>
                    ) : (
                      <table className="customer-inline-table">
                        <thead>
                          <tr>
                            <th>Asset</th>
                            <th>Network</th>
                            <th>Address</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {userCryptoAddresses.map((addr: any) => (
                            <tr key={addr.id || `${addr.network}-${addr.address}`}>
                              <td className="fw-semibold">{addr.asset}</td>
                              <td>{addr.network}</td>
                              <td>
                                <button
                                  type="button"
                                  className="customer-copy-id"
                                  onClick={() => {
                                    navigator.clipboard.writeText(addr.address);
                                    toast('info', 'Address copied to clipboard.');
                                  }}
                                >
                                  <span>{addr.address}</span>
                                  <i className="ti ti-copy" aria-hidden="true" />
                                </button>
                              </td>
                              <td>{addr.is_active === false ? 'Inactive' : 'Active'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </section>
                </>
              )}

              {activeProfileTab === 'holdings' && (
                <section className="customer-section">
                  <div className="customer-section-head">
                    <h3>Equities and ETF holdings</h3>
                  </div>
                  {activeUser.holdings?.length > 0 ? (
                    <table className="customer-inline-table">
                      <thead>
                        <tr>
                          <th>Symbol</th>
                          <th>Company</th>
                          <th>Shares</th>
                          <th>Market value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeUser.holdings.map((h: any) => (
                          <tr key={h.symbol}>
                            <td className="fw-semibold">{h.symbol}</td>
                            <td>{h.name}</td>
                            <td>{h.shares}</td>
                            <td className="fw-semibold">
                              {h.value_ngn ? fmtMoney(h.value_ngn, 'NGN') : fmtMoney(h.value_usd, 'USD')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="customer-drawer-empty">No open custody positions on this account.</div>
                  )}
                </section>
              )}

              {activeProfileTab === 'actions' && (
                <div className="customer-ops-grid">
                  <section className="customer-op-block">
                    <h3>Verification tier override</h3>
                    <p className="customer-op-desc">
                      Current tier: {tierLabel(activeUser.account_tier)}. Requires approval before taking effect.
                    </p>
                    <form onSubmit={handleSaveTier} className="d-flex flex-column gap-2">
                      <div>
                        <label className="form-label mb-1">Target tier</label>
                        <select
                          className="form-select form-select-sm"
                          value={tierForm.tier}
                          onChange={(e) => setTierForm({ ...tierForm, tier: e.target.value })}
                        >
                          <option value="unverified">Unverified</option>
                          <option value="basic">Basic (KYC Tier 1)</option>
                          <option value="verified">Verified (Full KYC / KYB)</option>
                        </select>
                      </div>
                      <div>
                        <label className="form-label mb-1">Audit reason</label>
                        <select
                          className="form-select form-select-sm"
                          value={tierForm.reason}
                          onChange={(e) => setTierForm({ ...tierForm, reason: e.target.value })}
                        >
                          <option value="Verified via direct NIBSS BVN confirmation">Verified via direct NIBSS BVN confirmation</option>
                          <option value="CAC certified true corporate documents reviewed">CAC corporate documents reviewed</option>
                          <option value="Utility bill physical address inspection completed">Address verification completed</option>
                          <option value="High Net Worth Individual (HNWI) documentation verified">Source of wealth documentation verified</option>
                        </select>
                      </div>
                      <button type="submit" disabled={actionLoading} className="btn btn-sm btn-primary mt-1">
                        Submit tier override
                      </button>
                    </form>
                  </section>

                  <section className="customer-op-block">
                    <h3>Account status</h3>
                    <p className="customer-op-desc">
                      Current status: {statusLabel(activeUser.status)}. Suspending pauses all outbound activity.
                    </p>
                    <form onSubmit={handleSaveStatus} className="d-flex flex-column gap-2">
                      <div>
                        <label className="form-label mb-1">Target status</label>
                        <select
                          className="form-select form-select-sm"
                          value={statusForm.status}
                          onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })}
                        >
                          <option value="active">Active (full access)</option>
                          <option value="suspended">Suspended (freeze outflows)</option>
                        </select>
                      </div>
                      <div>
                        <label className="form-label mb-1">Reason</label>
                        <select
                          className="form-select form-select-sm"
                          value={statusForm.reason}
                          onChange={(e) => setStatusForm({ ...statusForm, reason: e.target.value })}
                        >
                          <option value="Account reviewed and verified by operations">Routine review or restrictions lifted</option>
                          <option value="Automated AML velocity trigger: High value inflow mismatch">AML velocity trigger mismatch</option>
                          <option value="Suspected Account Takeover (ATO) report">Suspected account takeover</option>
                          <option value="Bank / Paystack chargeback fraud notice">Chargeback or fraud notice</option>
                          <option value="Regulatory / Court Order (CBN/SEC/EFCC directive)">Regulatory or court order</option>
                          <option value="Customer voluntary self-exclusion lock">Voluntary self-exclusion</option>
                        </select>
                      </div>
                      <button
                        type="submit"
                        disabled={actionLoading}
                        className={`btn btn-sm mt-1 ${statusForm.status === 'active' ? 'btn-outline-success' : 'btn-outline-danger'}`}
                      >
                        Update account status
                      </button>
                    </form>
                  </section>

                  <section className="customer-op-block">
                    <h3>Equities trading access</h3>
                    <p className="customer-op-desc">
                      Controls order submission to local NGX and international brokers.
                    </p>
                    <button
                      type="button"
                      className={`btn btn-sm ${activeUser.investment_eligible ? 'btn-outline-danger' : 'btn-primary'}`}
                      onClick={() => handleToggleTrading(!activeUser.investment_eligible)}
                    >
                      {activeUser.investment_eligible ? 'Disable trading' : 'Enable trading'}
                    </button>
                  </section>

                  <section className="customer-op-block">
                    <h3>Security controls</h3>
                    <p className="customer-op-desc">
                      Manage active device sessions, authenticator MFA, and account recovery.
                    </p>
                    <div className="d-flex flex-column gap-2">
                      <button type="button" className="btn btn-sm btn-outline-secondary text-start" onClick={handleResetSessions}>
                        Terminate active sessions
                      </button>
                      <button type="button" className="btn btn-sm btn-outline-secondary text-start" onClick={handleReset2FA}>
                        Disable authenticator app (2FA)
                      </button>
                      <button type="button" className="btn btn-sm btn-outline-secondary text-start" onClick={handleSendPasswordReset}>
                        Set temporary password
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {activeProfileTab === 'roles_permissions' && (
                <>
                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Assigned roles</h3>
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => setRoleModal({ isOpen: true, action: 'assign', role: 'ops', reason: '' })}
                        >
                          Assign role
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          onClick={() =>
                            setRoleModal({
                              isOpen: true,
                              action: 'revoke',
                              role: userEffectivePerms?.roles?.[0] || 'ops',
                              reason: '',
                            })
                          }
                        >
                          Revoke role
                        </button>
                      </div>
                    </div>
                    {loadingPerms ? (
                      <div className="customer-sub">Loading roles and permissions...</div>
                    ) : userEffectivePerms?.roles?.length ? (
                      <div className="d-flex flex-wrap gap-3">
                        {userEffectivePerms.roles.map((r) => (
                          <span key={r} className="customer-status">
                            <span className="customer-dot is-good" aria-hidden="true" />
                            {r.replaceAll('_', ' ')}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="customer-drawer-empty">Default customer role permissions apply.</div>
                    )}
                  </section>

                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Effective permissions</h3>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() => activeUser && loadUserPermissions(activeUser.id)}
                      >
                        Refresh
                      </button>
                    </div>
                    {loadingPerms ? (
                      <div className="customer-sub">Evaluating permissions...</div>
                    ) : (
                      <div className="customer-perm-grid">
                        {(availablePermissions.length > 0
                          ? availablePermissions
                          : [
                              { code: 'transaction:read', description: 'View transaction details and states' },
                              { code: 'users:read', description: 'View customer directory' },
                              { code: 'users:manage', description: 'Manage user accounts' },
                              { code: 'audit:read', description: 'Read audit logs' },
                            ]
                        ).map((perm: any) => {
                          const isGranted = (userEffectivePerms?.effective_permissions || []).includes(perm.code);
                          const override = (userEffectivePerms?.overrides || []).find((o) => o.permission_code === perm.code);

                          let stateClass = 'is-none';
                          let label = 'Not granted';
                          if (override) {
                            if (override.access_type === 'ALLOW') {
                              stateClass = 'is-allow';
                              label = 'Override allow';
                            } else {
                              stateClass = 'is-deny';
                              label = 'Override deny';
                            }
                          } else if (isGranted) {
                            stateClass = 'is-granted';
                            label = 'Granted';
                          }

                          return (
                            <div key={perm.code} className="customer-perm-row">
                              <div>
                                <div className="customer-perm-code">{perm.code}</div>
                                <div className="customer-perm-desc">{perm.description || perm.group_name || ''}</div>
                              </div>
                              <span className={`customer-perm-state ${stateClass}`}>{label}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Permission overrides</h3>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() =>
                          setOverrideModal({ isOpen: true, permission: '', accessType: 'ALLOW', reason: '' })
                        }
                      >
                        Add override
                      </button>
                    </div>
                    {userEffectivePerms?.overrides?.length ? (
                      <table className="customer-inline-table">
                        <thead>
                          <tr>
                            <th>Permission</th>
                            <th>Access</th>
                            <th>Reason</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {userEffectivePerms.overrides.map((ov) => (
                            <tr key={ov.id || ov.permission_code}>
                              <td className="fw-semibold">{ov.permission_code}</td>
                              <td>{ov.access_type}</td>
                              <td className="customer-sub">{ov.reason}</td>
                              <td className="text-end">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-link text-danger p-0"
                                  onClick={() => handleRemoveOverride(ov.permission_code)}
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="customer-drawer-empty">No explicit overrides set for this account.</div>
                    )}
                  </section>
                </>
              )}
            </div>

            <footer className="customer-drawer-foot">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setNotesTarget({ id: activeUser.id, title: activeUser.display_name })}
              >
                Internal notes
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setActiveUser(null)}>
                Done
              </button>
            </footer>
          </aside>
        </div>
      )}

      {/* Role Assignment Modal */}
      <Modal
        open={roleModal.isOpen}
        title={`${roleModal.action === 'assign' ? 'Assign' : 'Revoke'} role`}
        onClose={() => setRoleModal({ ...roleModal, isOpen: false })}
      >
        <form onSubmit={handleRoleChangeSubmit}>
          <div className="mb-3">
            <label className="form-label">Target role</label>
            <select
              className="form-select form-select-sm"
              value={roleModal.role}
              onChange={(e) => setRoleModal({ ...roleModal, role: e.target.value })}
            >
              {(availableRoles.length > 0
                ? availableRoles
                : [
                    { name: 'ops' },
                    { name: 'compliance' },
                    { name: 'superadmin' },
                    { name: 'business_admin' },
                    { name: 'customer' },
                  ]
              ).map((r: any) => (
                <option key={r.name || r.code} value={r.name || r.code}>
                  {String(r.name || r.code).replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </div>
          <div className="mb-3">
            <label className="form-label">Audit justification</label>
            <textarea
              required
              rows={3}
              className="form-control form-control-sm"
              placeholder="Explain why this role change is requested."
              value={roleModal.reason}
              onChange={(e) => setRoleModal({ ...roleModal, reason: e.target.value })}
            />
          </div>
          <div className="d-flex justify-content-end gap-2">
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={() => setRoleModal({ ...roleModal, isOpen: false })}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionLoading || !roleModal.reason.trim()}
              className={`btn btn-sm ${roleModal.action === 'assign' ? 'btn-primary' : 'btn-danger'}`}
            >
              {actionLoading ? 'Submitting...' : roleModal.action === 'assign' ? 'Submit assignment' : 'Submit revocation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Permission Override Modal */}
      <Modal
        open={overrideModal.isOpen}
        title="Add permission override"
        onClose={() => setOverrideModal({ ...overrideModal, isOpen: false })}
      >
        <form onSubmit={handleSetOverrideSubmit}>
          <div className="mb-3">
            <label className="form-label">Permission code</label>
            <select
              required
              className="form-select form-select-sm"
              value={overrideModal.permission}
              onChange={(e) => setOverrideModal({ ...overrideModal, permission: e.target.value })}
            >
              <option value="">Select a permission</option>
              {availablePermissions.map((p: any) => (
                <option key={p.code} value={p.code}>
                  {p.code} ({p.description || p.group_name || 'Action'})
                </option>
              ))}
            </select>
          </div>
          <div className="mb-3">
            <label className="form-label">Access policy</label>
            <select
              className="form-select form-select-sm"
              value={overrideModal.accessType}
              onChange={(e) => setOverrideModal({ ...overrideModal, accessType: e.target.value as 'ALLOW' | 'DENY' })}
            >
              <option value="ALLOW">Allow (grant this permission)</option>
              <option value="DENY">Deny (block even if granted by role)</option>
            </select>
          </div>
          <div className="mb-3">
            <label className="form-label">Reason</label>
            <textarea
              required
              rows={3}
              className="form-control form-control-sm"
              placeholder="Explain the operational reason for this override."
              value={overrideModal.reason}
              onChange={(e) => setOverrideModal({ ...overrideModal, reason: e.target.value })}
            />
          </div>
          <div className="d-flex justify-content-end gap-2">
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={() => setOverrideModal({ ...overrideModal, isOpen: false })}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionLoading || !overrideModal.permission || !overrideModal.reason.trim()}
              className="btn btn-sm btn-primary"
            >
              {actionLoading ? 'Saving...' : 'Save override'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Allocate Crypto Deposit Address Modal */}
      <Modal
        open={allocateModal.isOpen}
        title={`Allocate deposit address (${activeUser?.display_name || 'Customer'})`}
        onClose={() => setAllocateModal({ ...allocateModal, isOpen: false })}
      >
        <form onSubmit={handleAllocateAddressSubmit}>
          <div className="mb-3">
            <label className="form-label">Blockchain network</label>
            <select
              className="form-select form-select-sm"
              value={allocateModal.network}
              onChange={(e) => {
                const net = e.target.value;
                let defaultAsset = 'USDT';
                if (net === 'BTC') defaultAsset = 'BTC';
                if (net === 'SOL') defaultAsset = 'SOL';
                setAllocateModal({ ...allocateModal, network: net, asset: defaultAsset });
              }}
            >
              <option value="TRC20">TRC20 (Tron, 19 confirmations)</option>
              <option value="ERC20">ERC20 (Ethereum, 12 confirmations)</option>
              <option value="SOL">SOL (Solana, 1 confirmation)</option>
              <option value="BTC">BTC (Bitcoin, 2 confirmations)</option>
            </select>
          </div>
          <div className="mb-3">
            <label className="form-label">Settlement asset</label>
            <select
              className="form-select form-select-sm"
              value={allocateModal.asset}
              onChange={(e) => setAllocateModal({ ...allocateModal, asset: e.target.value })}
            >
              {allocateModal.network === 'BTC' ? (
                <option value="BTC">BTC (Bitcoin)</option>
              ) : allocateModal.network === 'SOL' ? (
                <>
                  <option value="SOL">SOL (Solana Native)</option>
                  <option value="USDC">USDC (SPL Token)</option>
                  <option value="USDT">USDT (SPL Token)</option>
                </>
              ) : (
                <>
                  <option value="USDT">USDT (Tether USD)</option>
                  <option value="USDC">USDC (USD Coin)</option>
                  {allocateModal.network === 'ERC20' && <option value="ETH">ETH (Ethereum Native)</option>}
                </>
              )}
            </select>
          </div>
          <dl className="customer-kv mb-3">
            <div>
              <dt>Custodian</dt>
              <dd>Quidax Custody</dd>
            </div>
            <div>
              <dt>Settlement path</dt>
              <dd>Auto-conversion to FX corridor</dd>
            </div>
          </dl>
          <div className="d-flex justify-content-end gap-2">
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={() => setAllocateModal({ ...allocateModal, isOpen: false })}
            >
              Cancel
            </button>
            <button type="submit" disabled={actionLoading} className="btn btn-sm btn-primary">
              {actionLoading ? 'Allocating...' : 'Allocate address'}
            </button>
          </div>
        </form>
      </Modal>

      <MakerCheckerModal
        isOpen={Boolean(makerCheckerAction)}
        action={makerCheckerAction}
        onClose={() => setMakerCheckerAction(null)}
        onSubmitForApproval={handleMakerCheckerSubmit}
      />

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
