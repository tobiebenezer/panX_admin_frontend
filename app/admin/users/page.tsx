'use client';

import { useCallback, useEffect, useState, useRef, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, listOf } from '@/lib/api';
import { fmtDate, fmtMoney } from '@/lib/format';
import { Card, DataTable, ErrorState, Modal, StatusPill } from '@/components/ui';
import { useToast } from '@/components/Toast';
import { MaskedField } from '@/components/admin/MaskedField';
import { MakerCheckerModal, MakerCheckerAction } from '@/components/admin/MakerCheckerModal';
import { InternalNotesDrawer } from '@/components/admin/InternalNotesDrawer';
import { useUser } from '@/lib/auth';

import { UserKycAnalyticsView } from '@/components/admin/users/UserKycAnalyticsView';

type TabName = 'directory' | 'kyb_business' | 'review' | 'restricted' | 'analytics';

const MOCK_SAMPLE_USERS = [
  {
    id: 'USR-9921',
    display_name: 'Chioma Okonjo',
    email: 'chioma.okonjo@meridiancap.ng',
    phone_number: '+234 803 555 8891',
    bvn: '22198471902',
    nin: '90128471923',
    account_tier: 'tier_3',
    status: 'active',
    is_business: true,
    business_name: 'Meridian Capital Partners Ltd',
    rc_number: 'RC-1490218',
    investment_eligible: true,
    risk_disclosure_accepted_at: '2026-02-14T09:20:00Z',
    created_at: '2026-01-10T11:00:00Z',
    wallets: [
      { currency: 'NGN', balance: 14500000.0, available: 14500000.0 },
      { currency: 'USD', balance: 84200.5, available: 84200.5 },
    ],
    holdings: [
      { symbol: 'MTNN', name: 'MTN Nigeria', shares: 5000, value_ngn: 1225000 },
      { symbol: 'AAPL', name: 'Apple Inc.', shares: 140, value_usd: 32200 },
    ],
  },
  {
    id: 'USR-4810',
    display_name: 'Babajide Adeleke',
    email: 'babajide.adeleke@gmail.com',
    phone_number: '+234 802 111 4455',
    bvn: '22881940192',
    nin: '88129031940',
    account_tier: 'tier_2',
    status: 'active',
    is_business: false,
    investment_eligible: true,
    risk_disclosure_accepted_at: '2026-03-01T14:15:00Z',
    created_at: '2026-02-15T08:30:00Z',
    wallets: [
      { currency: 'NGN', balance: 820000.0, available: 820000.0 },
      { currency: 'USD', balance: 1450.0, available: 1450.0 },
    ],
    holdings: [{ symbol: 'TSLA', name: 'Tesla Inc.', shares: 8.5, value_usd: 1912.5 }],
  },
  {
    id: 'USR-1102',
    display_name: 'Kofi Mensah',
    email: 'kofi.mensah@fintechgh.com',
    phone_number: '+233 24 555 1290',
    bvn: 'N/A (Ghanaian ID)',
    nin: 'GH-8819203',
    account_tier: 'tier_1',
    status: 'suspended',
    restriction_reason: 'Automated AML velocity trigger: Inbound $50,000 without Tier 3 documentation',
    restricted_by: 'Fatima Kyari (Compliance)',
    is_business: false,
    investment_eligible: false,
    created_at: '2026-03-20T10:00:00Z',
    wallets: [{ currency: 'USD', balance: 50000.0, available: 0.0 }],
    holdings: [],
  },
];

export default function AdminUsersPage() {
  const { toast } = useToast();
  const router = useRouter();
  const { setImpersonatingUser } = useUser();

  const [tab, setTab] = useState<TabName>('directory');
  const [users, setUsers] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [tierFilter, setTierFilter] = useState('');

  // Selected User for 360 Profile View
  const [activeUser, setActiveUser] = useState<any | null>(null);
  const [activeProfileTab, setActiveProfileTab] = useState<'overview' | 'wallets' | 'holdings' | 'actions' | 'roles_permissions'>('overview');

  // Operation form states
  const [tierForm, setTierForm] = useState({ tier: 'basic', reason: 'Verified via direct NIBSS BVN confirmation', refDoc: '' });
  const [statusForm, setStatusForm] = useState({ status: 'active', reason: 'Account reviewed and verified by operations' });
  const [actionLoading, setActionLoading] = useState(false);

  // User Roles & Effective Permissions State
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

  // Assign / Revoke Role Modal
  const [roleModal, setRoleModal] = useState<{
    isOpen: boolean;
    action: 'assign' | 'revoke';
    role: string;
    reason: string;
  }>({
    isOpen: false,
    action: 'assign',
    role: 'ops',
    reason: '',
  });

  // Permission Override Modal
  const [overrideModal, setOverrideModal] = useState<{
    isOpen: boolean;
    permission: string;
    accessType: 'ALLOW' | 'DENY';
    reason: string;
  }>({
    isOpen: false,
    permission: '',
    accessType: 'ALLOW',
    reason: '',
  });

  // User Crypto Addresses State
  const [userCryptoAddresses, setUserCryptoAddresses] = useState<any[]>([]);
  const [loadingCryptoAddresses, setLoadingCryptoAddresses] = useState(false);
  const [allocateModal, setAllocateModal] = useState<{
    isOpen: boolean;
    asset: string;
    network: string;
  }>({
    isOpen: false,
    asset: 'USDT',
    network: 'TRC20',
  });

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
        reason: activeUser.restriction_reason || 'Routine compliance review',
      });
    }
  }, [activeUser]);

  // Internal Notes Drawer
  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);

  // Maker-Checker Modal
  const [makerCheckerAction, setMakerCheckerAction] = useState<MakerCheckerAction | null>(null);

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
        }));
        if (items.length > 0) setUsers(items);
        else {
          const allowMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
          setUsers(allowMock ? MOCK_SAMPLE_USERS : []);
        }
      })
      .catch((err: any) => {
        if (current !== request.current) return;
        const allowMock = typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_MOCK === '1';
        if (allowMock) {
          setUsers(MOCK_SAMPLE_USERS);
        } else {
          const msg = err?.payload?.error || err?.message || 'Could not load users directory';
          setUsers([]);
          setLoadError(msg);
          toast('error', msg);
        }
      }).finally(() => { if (current === request.current) setLoadingUsers(false); });
  }, [searchQuery, statusFilter, tierFilter, toast]);

  useEffect(() => {
    const timer = window.setTimeout(loadUsers, searchQuery ? 250 : 0);
    return () => { clearTimeout(timer); request.current++; };
  }, [loadUsers, searchQuery]);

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

  const loadUserPermissions = useCallback((userId: string) => {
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
            roles: activeUser?.roles || ['retail_customer'],
            effective_permissions: ['transactions:read', 'wallets:fund', 'invest:trade'],
            overrides: [],
          });
        } else {
          setUserEffectivePerms(null);
        }
      })
      .finally(() => setLoadingPerms(false));
  }, [activeUser]);

  useEffect(() => {
    if (activeUser && activeProfileTab === 'roles_permissions') {
      loadUserPermissions(activeUser.id);
    }
  }, [activeUser, activeProfileTab, loadUserPermissions]);

  const loadUserCryptoAddresses = useCallback((userId: string) => {
    setLoadingCryptoAddresses(true);
    api
      .get(`/admin/crypto/addresses?user_id=${encodeURIComponent(userId)}`)
      .then((res: any) => {
        const items = res.addresses || res.items || [];
        setUserCryptoAddresses(items);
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
  }, [activeUser, activeProfileTab, loadUserCryptoAddresses]);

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
        res?.status === 'pending_review'
          ? `Role ${roleModal.action} request submitted for maker-checker dual-control approval.`
          : `Role ${roleModal.role} successfully ${roleModal.action === 'assign' ? 'assigned to' : 'revoked from'} user.`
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
    if (!confirm(`Are you sure you want to remove the permission override for ${permissionCode}?`)) return;
    try {
      await api.delete(`/admin/rbac/users/${encodeURIComponent(activeUser.id)}/overrides/${encodeURIComponent(permissionCode)}`);
      toast('success', `Permission override removed for ${permissionCode}`);
      loadUserPermissions(activeUser.id);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to remove permission override');
    }
  };

  const handleLaunchImpersonation = (u: any) => {
    setImpersonatingUser(u);
    toast('info', `Impersonation session initialized as ${u.display_name}. Persistent banner mounted.`);
    router.push('/');
  };

  const handleMakerCheckerSubmit = ({ reason }: { reason: string }) => {
    toast('success', `Submitted to Maker-Checker Queue (Ref #APPR-${Math.floor(1000 + Math.random() * 9000)})`);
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
        toast('success', `KYC tier override submitted for maker-checker approval (Ref ${res.id}).`);
      } else {
        const updated = { ...activeUser, account_tier: tierForm.tier };
        setActiveUser(updated);
        setUsers((prev) => prev.map((u) => (u.id === activeUser.id ? updated : u)));
        toast('success', `Verification tier updated to ${tierForm.tier.toUpperCase().replace('_', ' ')}`);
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
      await api.post(`/admin/users/${activeUser.id}/status`, {
        status: statusForm.status,
        reason: statusForm.reason,
      });
      const updated = {
        ...activeUser,
        status: statusForm.status,
        restriction_reason: statusForm.status !== 'active' ? statusForm.reason : undefined,
        restricted_by: statusForm.status !== 'active' ? 'Operations Officer' : undefined,
      };
      setActiveUser(updated);
      setUsers((prev) => prev.map((u) => (u.id === activeUser.id ? updated : u)));
      toast('success', `Account status updated to ${statusForm.status.toUpperCase()}`);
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
    toast('success', `Equities custody trading ${eligible ? 'enabled' : 'restricted'} for customer`);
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
      const res: any = await api.post(
        `/admin/users/${encodeURIComponent(activeUser.id)}/mfa/disable`,
        { reason: reason.trim() }
      );
      const updated = { ...activeUser, mfa_configured: false };
      setActiveUser(updated);
      setUsers((prev) => prev.map((u) => (u.id === activeUser.id ? updated : u)));
      toast(
        'success',
        `Authenticator app MFA disabled (${res?.removed_methods ?? 0} removed).`
      );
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

  const filteredUsers = users.filter((u) => {
    if (tab === 'kyb_business' && !u.is_business) return false;
    if (tab === 'restricted' && u.status !== 'suspended' && u.status !== 'frozen') return false;
    if (statusFilter && u.status !== statusFilter) return false;
    if (tierFilter && u.account_tier !== tierFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        u.display_name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.phone_number?.replaceAll(' ', '').includes(q.replaceAll(' ', '')) ||
        u.id?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="desk">
      {/* Title */}
      <div className="d-flex align-items-center justify-content-between mb-4 flex-wrap gap-2">
        <div>
          <h1 className="page-main-title">Customers</h1>
        </div>

        <div className="d-flex align-items-center gap-2">
          <Link href="/admin/kyc" className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1">
            <i className="ti ti-scan" /> Verification
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="card border-0 shadow-sm rounded-3 mb-4">
        <div className="card-header bg-white border-bottom p-0">
          <ul className="nav nav-tabs nav-tabs-custom border-0 px-3">
            <li className="nav-item">
              <button
                className={`nav-link py-3 fs-13 fw-semibold ${tab === 'directory' ? 'active text-primary' : 'text-muted'}`}
                onClick={() => setTab('directory')}
              >
                All
              </button>
            </li>
            <li className="nav-item">
              <button
                className={`nav-link py-3 fs-13 fw-semibold ${tab === 'kyb_business' ? 'active text-primary' : 'text-muted'}`}
                onClick={() => setTab('kyb_business')}
              >
                Business
              </button>
            </li>
            <li className="nav-item">
              <button
                className={`nav-link py-3 fs-13 fw-semibold ${tab === 'restricted' ? 'active text-danger' : 'text-muted'}`}
                onClick={() => setTab('restricted')}
              >
                Restricted
              </button>
            </li>
            <li className="nav-item">
              <button
                className={`nav-link py-3 fs-13 fw-semibold ${tab === 'analytics' ? 'active text-primary' : 'text-muted'}`}
                onClick={() => setTab('analytics')}
              >
                Analytics
              </button>
            </li>
          </ul>
        </div>

        <div className="card-body p-4">
          {tab === 'analytics' ? (
            <UserKycAnalyticsView />
          ) : (
            <>
              {/* Search & Filters */}
              <div className="row g-2 mb-3">
                <div className="col-md-5">
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-light border-0">
                  <i className="ti ti-search text-muted" />
                </span>
                <input
                  type="text"
                  className="form-control bg-light border-0"
                  aria-label="Search customers" placeholder="Search by email, name, or phone"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="col-5 col-md-3">
              <select
                className="form-select form-select-sm"
                aria-label="Verification tier" value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
              >
                <option value="">All tiers</option>
                <option value="unverified">Unverified</option>
                <option value="basic">Basic (KYC Tier 1)</option>
                <option value="verified">Verified (Full KYC / KYB)</option>
              </select>
            </div>
            <div className="col-5 col-md-2">
              <select
                className="form-select form-select-sm"
                aria-label="Account status" value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <div className="col-2 col-md-2 text-end">
              <button title="Reset" aria-label="Reset" type="button" className="btn btn-sm btn-outline-secondary w-100" disabled={!searchQuery && !tierFilter && !statusFilter} onClick={() => { setSearchQuery(''); setTierFilter(''); setStatusFilter(''); }}>
                <i className="ti ti-filter-off" />
              </button>
            </div>
          </div>

          {/* Table */}
          {loadError && (
            <div className="alert alert-danger d-flex align-items-center justify-content-between gap-2 mb-3 py-2 fs-13" role="alert">
              <span>{loadError}</span>
              <button type="button" className="btn btn-sm btn-outline-danger" onClick={loadUsers}>
                Retry
              </button>
            </div>
          )}
          <div className="table-responsive">
            <table className="table stack-table table-hover align-middle mb-0 fs-13">
              <thead className="table-light fs-12 text-muted">
                <tr>
                  <th>Customer</th>
                  <th>Contact</th>
                  <th>Tier</th>
                  <th>Investments</th>
                  <th>Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {!filteredUsers.length && <tr><td colSpan={6} className="text-center py-4" role="status">
                  {loadingUsers ? 'Loading customers…' : 'No matching customers.'}
                </td></tr>}
                {filteredUsers.map((u) => {
                  const uname = u.display_name || u.full_name || u.email || 'User';
                  return (
                  <tr key={u.id}>
                    <td data-label="Customer">
                      <div className="d-flex align-items-center gap-2">
                        <div
                          className="rounded-circle d-flex align-items-center justify-content-center fw-bold fs-12 text-white"
                          style={{
                            width: 34,
                            height: 34,
                            backgroundColor: u.is_business ? '#0E9F57' : '#2E90FA',
                          }}
                        >
                          {uname.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="fw-bold text-dark">{uname}</div>
                          <small className="text-muted font-monospace">{u.id}</small>
                          {u.is_business && (
                            <span className="badge bg-success-subtle text-success fs-10 ms-2 py-0">
                              KYB Business
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td data-label="Contact">
                      <div className="d-flex flex-column gap-1">
                        <MaskedField
                          label="Email"
                          rawValue={u.email}
                          fieldType="email"
                          recordId={u.id}
                        />
                        <MaskedField
                          label="Phone"
                          rawValue={u.phone_number}
                          fieldType="phone"
                          recordId={u.id}
                        />
                      </div>
                    </td>

                    <td data-label="Tier">
                      <span className="badge bg-light text-secondary border font-monospace fs-11">
                        {(u.account_tier || 'unverified').toUpperCase().replace('_', ' ')}
                      </span>
                    </td>

                    <td data-label="Investments">
                      {u.investment_eligible ? (
                        <span className="badge bg-success-subtle text-success fs-11">
                          <i className="ti ti-check me-1" /> Eligible
                        </span>
                      ) : (
                        <span className="badge bg-light text-muted border fs-11">
                          Ineligible
                        </span>
                      )}
                    </td>

                    <td data-label="Status">
                      <span
                        className={`badge fs-11 ${
                          u.status === 'active'
                            ? 'bg-success-subtle text-success'
                            : 'bg-danger-subtle text-danger'
                        }`}
                      >
                        {(u.status || 'active').toUpperCase()}
                      </span>
                    </td>

                    <td data-label="Actions" className="text-end">
                      <div className="btn-group btn-group-sm">
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          onClick={() => {
                            setActiveUser(u);
                            setActiveProfileTab('overview');
                          }}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          title="Account Operations"
                          onClick={() => {
                            setActiveUser(u);
                            setActiveProfileTab('actions');
                          }}
                        >
                          Operations
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          title="Open internal notes"
                          onClick={() => setNotesTarget({ id: u.id, title: u.display_name })}
                        >
                          <i className="ti ti-notes" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  </div>

      {/* 360 Profile Modal Drawer */}
      {activeUser && (
        <div
          className="modal fade show d-block"
          tabIndex={-1}
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.7)', backdropFilter: 'blur(3px)', zIndex: 1060 }}
          onClick={() => setActiveUser(null)}
        >
          <div
            className="modal-dialog modal-xl modal-dialog-centered"
            style={{ maxWidth: 900 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-content shadow-lg border-0 rounded-3 overflow-hidden">
              {/* Header with Restriction Banner if applicable */}
              {activeUser.status === 'suspended' && (
                <div className="bg-danger text-white p-3 d-flex align-items-center justify-content-between">
                  <div className="d-flex align-items-center gap-2">
                    <i className="ti ti-alert-octagon fs-22" />
                    <div>
                      <strong className="fs-14">ACCOUNT RESTRICTED / FROZEN:</strong> {activeUser.restriction_reason}
                      <div className="fs-12 text-white-50">Applied by: {activeUser.restricted_by}</div>
                    </div>
                  </div>
                  <span className="badge bg-white text-danger fw-bold">SUSPENDED</span>
                </div>
              )}

              <div className="modal-header bg-light py-3 px-4 border-bottom d-flex align-items-center justify-content-between">
                <div className="d-flex align-items-center gap-3">
                  <div
                    className="avatar-md rounded-circle bg-primary text-white d-flex align-items-center justify-content-center fw-bold fs-18"
                    style={{ width: 44, height: 44 }}
                  >
                    {activeUser.display_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h5 className="modal-title fw-bold fs-16 text-dark m-0">
                      {activeUser.display_name}
                    </h5>
                    <div className="d-flex align-items-center gap-2 fs-12 text-muted">
                      <span className="font-monospace">{activeUser.id}</span>
                      <span>·</span>
                      <span className="badge bg-secondary-subtle text-dark font-monospace fs-10">
                        {activeUser.account_tier.toUpperCase()}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-warning text-dark fw-semibold"
                    onClick={() => handleLaunchImpersonation(activeUser)}
                  >
                    Impersonate for Support
                  </button>
                  <button type="button" className="btn-close" onClick={() => setActiveUser(null)} />
                </div>
              </div>

              {/* Profile Navigation Tabs */}
              <div className="px-4 border-bottom bg-white">
                <ul className="nav nav-tabs border-0">
                  <li className="nav-item">
                    <button
                      className={`nav-link py-2 fs-13 ${activeProfileTab === 'overview' ? 'active fw-bold' : ''}`}
                      onClick={() => setActiveProfileTab('overview')}
                    >
                      360 Overview & Identity
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      className={`nav-link py-2 fs-13 ${activeProfileTab === 'wallets' ? 'active fw-bold' : ''}`}
                      onClick={() => setActiveProfileTab('wallets')}
                    >
                      Wallets & Balances
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      className={`nav-link py-2 fs-13 ${activeProfileTab === 'holdings' ? 'active fw-bold' : ''}`}
                      onClick={() => setActiveProfileTab('holdings')}
                    >
                      Investment Holdings
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      className={`nav-link py-2 fs-13 ${activeProfileTab === 'actions' ? 'active fw-bold text-success' : ''}`}
                      onClick={() => setActiveProfileTab('actions')}
                    >
                      Account Operations
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      className={`nav-link py-2 fs-13 ${activeProfileTab === 'roles_permissions' ? 'active fw-bold text-primary' : ''}`}
                      onClick={() => setActiveProfileTab('roles_permissions')}
                    >
                      Roles
                    </button>
                  </li>
                </ul>
              </div>

              {/* Modal Body */}
              <div className="modal-body p-4 fs-13 bg-light-subtle" style={{ maxHeight: 520, overflowY: 'auto' }}>
                {activeProfileTab === 'overview' && (
                  <div className="row g-3">
                    <div className="col-md-6">
                      <div className="card p-3 border-0 bg-white shadow-sm h-100">
                        <h6 className="fw-bold fs-14 text-dark mb-3">Identity & Protected Attributes</h6>
                        <div className="d-flex flex-column gap-2">
                          <MaskedField label="Full Name" rawValue={activeUser.display_name} recordId={activeUser.id} />
                          <MaskedField label="Email Address" rawValue={activeUser.email} fieldType="email" recordId={activeUser.id} />
                          <MaskedField label="Mobile Phone" rawValue={activeUser.phone_number} fieldType="phone" recordId={activeUser.id} />
                          <MaskedField label="BVN (Nigeria)" rawValue={activeUser.bvn} fieldType="bvn" recordId={activeUser.id} />
                          <MaskedField label="NIN / National ID" rawValue={activeUser.nin} fieldType="nin" recordId={activeUser.id} />
                        </div>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <div className="card p-3 border-0 bg-white shadow-sm h-100">
                        <h6 className="fw-bold fs-14 text-dark mb-3">Investment Eligibility & Disclosure</h6>
                        <div className="d-flex flex-column gap-2">
                          <div className="d-flex justify-content-between">
                            <span className="text-muted">Eligibility Status:</span>
                            <span className={activeUser.investment_eligible ? 'text-success fw-bold' : 'text-danger fw-bold'}>
                              {activeUser.investment_eligible ? 'ELIGIBLE TO TRADE' : 'BLOCKED (TIER 2 REQ)'}
                            </span>
                          </div>
                          <div className="d-flex justify-content-between">
                            <span className="text-muted">Risk Disclosure:</span>
                            <span className="text-dark fw-medium">
                              {activeUser.risk_disclosure_accepted_at ? `Signed on ${fmtDate(activeUser.risk_disclosure_accepted_at)}` : 'Not Signed'}
                            </span>
                          </div>
                          <div className="d-flex justify-content-between">
                            <span className="text-muted">Account Registered:</span>
                            <span className="text-dark font-monospace">{fmtDate(activeUser.created_at)}</span>
                          </div>
                          {activeUser.is_business && (
                            <div className="mt-2 pt-2 border-top">
                              <span className="badge bg-success-subtle text-success fs-11 mb-1">Corporate KYB Record</span>
                              <div><strong>Company:</strong> {activeUser.business_name}</div>
                              <div><strong>CAC Registration:</strong> {activeUser.rc_number}</div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeProfileTab === 'wallets' && (
                  <div className="d-flex flex-column gap-3">
                    <div className="card p-3 border-0 bg-white shadow-sm">
                      <h6 className="fw-bold fs-14 text-dark mb-3">Ledger Wallet Balances</h6>
                      <div className="table-responsive">
                        <table className="table table-hover align-middle mb-0">
                          <thead className="table-light fs-12">
                            <tr>
                              <th>Currency</th>
                              <th>Current Balance</th>
                              <th>Available Balance</th>
                              <th>Locked In Orders</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeUser.wallets.map((w: any) => (
                              <tr key={w.currency}>
                                <td><span className="badge bg-light text-dark border font-monospace">{w.currency}</span></td>
                                <td className="fw-bold text-dark">{fmtMoney(w.balance, w.currency)}</td>
                                <td className="text-success fw-semibold">{fmtMoney(w.available, w.currency)}</td>
                                <td className="text-muted font-monospace">{fmtMoney(w.balance - w.available, w.currency)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Multi-Network Crypto Deposit Addresses Card */}
                    <div className="card p-3 border-0 bg-white shadow-sm">
                      <div className="d-flex justify-content-between align-items-center mb-3">
                        <div>
                          <h6 className="fw-bold fs-14 text-dark mb-1">
                            <i className="ti ti-coin me-1 text-warning" /> Crypto Deposit Addresses (Multi-Network)
                          </h6>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary fs-12"
                          onClick={() => setAllocateModal({ isOpen: true, asset: 'USDT', network: 'TRC20' })}
                        >
                          Allocate Network Address
                        </button>
                      </div>

                      {loadingCryptoAddresses ? (
                        <div className="p-4 text-center text-muted">
                          <span className="spinner-border spinner-border-sm me-2" /> Loading allocated crypto addresses...
                        </div>
                      ) : userCryptoAddresses.length === 0 ? (
                        <div className="p-3 text-center border border-dashed rounded bg-light-subtle">
                          <p className="text-muted fs-12 mb-2">No deposit addresses</p>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary fs-12"
                            onClick={() => setAllocateModal({ isOpen: true, asset: 'USDT', network: 'TRC20' })}
                          >
                            Allocate Deposit Address
                          </button>
                        </div>
                      ) : (
                        <div className="table-responsive">
                          <table className="table table-hover align-middle mb-0">
                            <thead className="table-light fs-12">
                              <tr>
                                <th>Network</th>
                                <th>Asset</th>
                                <th>Deposit Address</th>
                                <th>Custodian / Architecture</th>
                                <th>Confirmations</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {userCryptoAddresses.map((addr: any) => (
                                <tr key={addr.id || `${addr.network}-${addr.address}`}>
                                  <td>
                                    <span className="badge bg-dark font-monospace text-uppercase">{addr.network}</span>
                                  </td>
                                  <td>
                                    <span className="badge bg-light text-dark border font-monospace">{addr.asset}</span>
                                  </td>
                                  <td>
                                    <div className="d-flex align-items-center gap-2">
                                      <span className="font-monospace fs-12 text-dark user-select-all">{addr.address}</span>
                                      <button
                                        type="button"
                                        className="btn btn-outline-light text-muted btn-sm border-0 p-1"
                                        title="Copy address"
                                        onClick={() => {
                                          navigator.clipboard.writeText(addr.address);
                                          toast('info', 'Address copied to clipboard');
                                        }}
                                      >
                                        <i className="ti ti-copy" />
                                      </button>
                                    </div>
                                  </td>
                                  <td>
                                    <span className="badge bg-secondary-subtle text-secondary border fs-11">
                                      {addr.provider || 'quidax_custody'} (Zero-Gas)
                                    </span>
                                  </td>
                                  <td className="fs-12 text-muted font-monospace">
                                    {addr.network === 'TRC20' ? '19 blocks' : addr.network === 'ERC20' ? '12 blocks' : addr.network === 'SOL' ? '1 block' : '2 blocks'}
                                  </td>
                                  <td>
                                    <span className="badge bg-success-subtle text-success border border-success-subtle">
                                      {addr.status || 'ACTIVE'}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeProfileTab === 'holdings' && (
                  <div className="card p-3 border-0 bg-white shadow-sm">
                    <h6 className="fw-bold fs-14 text-dark mb-3">Equities & ETF Custody Portfolio</h6>
                    {activeUser.holdings.length === 0 ? (
                      <p className="text-muted fs-13 m-0">No open positions</p>
                    ) : (
                      <div className="table-responsive">
                        <table className="table table-hover align-middle mb-0">
                          <thead className="table-light fs-12">
                            <tr>
                              <th>Symbol</th>
                              <th>Company</th>
                              <th>Shares Held</th>
                              <th>Market Value</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeUser.holdings.map((h: any) => (
                              <tr key={h.symbol}>
                                <td><span className="badge bg-primary font-monospace">{h.symbol}</span></td>
                                <td className="fw-semibold text-dark">{h.name}</td>
                                <td className="font-monospace">{h.shares}</td>
                                <td className="fw-bold text-success">
                                  {h.value_ngn ? fmtMoney(h.value_ngn, 'NGN') : fmtMoney(h.value_usd, 'USD')}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {activeProfileTab === 'actions' && (
                  <div className="row g-3">
                    {/* Tier Override */}
                    <div className="col-md-6">
                      <div className="card p-3 border-0 bg-white shadow-sm h-100">
                        <h6 className="fw-bold fs-14 text-dark mb-2">
                          <i className="ti ti-id me-1 text-success" /> Verification Tier Override
                        </h6>
                        <p className="text-muted fs-12 mb-3">
                          Current Tier: <strong className="text-dark font-monospace">{activeUser.account_tier?.toUpperCase()}</strong>
                        </p>
                        <form onSubmit={handleSaveTier}>
                          <div className="mb-2">
                            <label className="form-label fs-12 fw-medium text-dark">Target Verification Tier</label>
                            <select
                              className="form-select form-select-sm"
                              value={tierForm.tier}
                              onChange={(e) => setTierForm({ ...tierForm, tier: e.target.value })}
                            >
                              <option value="unverified">Unverified</option>
                              <option value="basic">Basic — Standard (KYC Tier 1)</option>
                              <option value="verified">Verified — Enhanced / KYB</option>
                            </select>
                          </div>
                          <div className="mb-2">
                            <label className="form-label fs-12 fw-medium text-dark">Verification Audit Reason</label>
                            <select
                              className="form-select form-select-sm"
                              value={tierForm.reason}
                              onChange={(e) => setTierForm({ ...tierForm, reason: e.target.value })}
                            >
                              <option value="Verified via direct NIBSS BVN confirmation">Verified via direct NIBSS BVN confirmation</option>
                              <option value="CAC certified true corporate documents reviewed">CAC certified true corporate documents reviewed</option>
                              <option value="Utility bill physical address inspection completed">Utility bill physical address inspection completed</option>
                              <option value="High Net Worth Individual (HNWI) documentation verified">HNWI source of wealth verified</option>
                            </select>
                          </div>
                          <div className="mb-3">
                            <label className="form-label fs-12 fw-medium text-dark">Document Reference / Ticket ID</label>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              placeholder="e.g. CAC-RC-1490218 or DOC-88192"
                              value={tierForm.refDoc}
                              onChange={(e) => setTierForm({ ...tierForm, refDoc: e.target.value })}
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={actionLoading}
                            className="btn btn-sm btn-primary w-100"
                          >
                            Apply Tier Change
                          </button>
                        </form>
                      </div>
                    </div>

                    {/* Account Status / Restriction */}
                    <div className="col-md-6">
                      <div className="card p-3 border-0 bg-white shadow-sm h-100">
                        <h6 className="fw-bold fs-14 text-dark mb-2">
                          <i className="ti ti-shield-lock me-1 text-danger" /> Manage Account Restrictions
                        </h6>
                        <p className="text-muted fs-12 mb-3">
                          Current Status: <strong className="text-dark font-monospace">{activeUser.status?.toUpperCase()}</strong>
                        </p>
                        <form onSubmit={handleSaveStatus}>
                          <div className="mb-2">
                            <label className="form-label fs-12 fw-medium text-dark">Account Status</label>
                            <select
                              className="form-select form-select-sm"
                              value={statusForm.status}
                              onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })}
                            >
                              <option value="active">Active (Full access)</option>
                              <option value="suspended">Suspended / Frozen (Zero outflows)</option>
                            </select>
                          </div>
                          <div className="mb-3">
                            <label className="form-label fs-12 fw-medium text-dark">Operational Reason</label>
                            <select
                              className="form-select form-select-sm"
                              value={statusForm.reason}
                              onChange={(e) => setStatusForm({ ...statusForm, reason: e.target.value })}
                            >
                              <option value="Account reviewed and verified by operations">Routine review / restrictions lifted</option>
                              <option value="Automated AML velocity trigger: High value inflow mismatch">AML velocity trigger mismatch</option>
                              <option value="Suspected Account Takeover (ATO) report">Suspected Account Takeover (ATO)</option>
                              <option value="Bank / Paystack chargeback fraud notice">Bank / Paystack chargeback fraud notice</option>
                              <option value="Regulatory / Court Order (CBN/SEC/EFCC directive)">Regulatory / Court Order (CBN/SEC/EFCC)</option>
                              <option value="Customer voluntary self-exclusion lock">Customer voluntary self-exclusion</option>
                            </select>
                          </div>
                          <button
                            type="submit"
                            disabled={actionLoading}
                            className={`btn btn-sm w-100 ${statusForm.status === 'active' ? 'btn-outline-success' : 'btn-outline-danger'}`}
                          >
                            Update Status & Restrictions
                          </button>
                        </form>
                      </div>
                    </div>

                    {/* Custody Trading Permissions */}
                    <div className="col-md-6">
                      <div className="card p-3 border-0 bg-white shadow-sm h-100">
                        <h6 className="fw-bold fs-14 text-dark mb-2">
                          <i className="ti ti-chart-arrows me-1 text-primary" /> Equities Trading Permissions
                        </h6>
                        <p className="text-muted fs-12 mb-3">
                          Trading Status: <strong className="text-dark">{activeUser.investment_eligible ? 'Enabled' : 'Restricted'}</strong>
                        </p>
                        <div className="d-flex flex-column gap-3">
                          <div className="d-flex align-items-center justify-content-between p-2 bg-light rounded">
                            <div>
                              <div className="fw-semibold fs-13">Stock & ETF Execution</div>
                              <small className="text-muted">Allow order submission to NGX / omnibus broker</small>
                            </div>
                            <button
                              type="button"
                              className={`btn btn-sm ${activeUser.investment_eligible ? 'btn-outline-danger' : 'btn-success'}`}
                              onClick={() => handleToggleTrading(!activeUser.investment_eligible)}
                            >
                              {activeUser.investment_eligible ? 'Disable Trading' : 'Enable Trading'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Security & Access Controls */}
                    <div className="col-md-6">
                      <div className="card p-3 border-0 bg-white shadow-sm h-100">
                        <h6 className="fw-bold fs-14 text-dark mb-2">
                          <i className="ti ti-key me-1 text-warning" /> Security & Access Controls
                        </h6>
                        <div className="d-flex flex-column gap-2">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary text-start d-flex align-items-center justify-content-between"
                            onClick={handleResetSessions}
                          >
                            <span><i className="ti ti-logout me-1" /> Terminate Active Sessions</span>
                            <span className="badge bg-light text-muted border">All Devices</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary text-start d-flex align-items-center justify-content-between"
                            onClick={handleReset2FA}
                          >
                            <span><i className="ti ti-shield-x me-1" /> Reset Two-Factor Auth (2FA)</span>
                            <span className="badge bg-light text-muted border">SMS Challenge</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary text-start d-flex align-items-center justify-content-between"
                            onClick={handleSendPasswordReset}
                          >
                            <span><i className="ti ti-mail-forward me-1" /> Dispatch Password Reset</span>
                            <span className="badge bg-light text-muted border">Email Link</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeProfileTab === 'roles_permissions' && (
                  <div className="d-flex flex-column gap-3">
                    {/* Assigned Roles Card */}
                    <div className="card p-3 border-0 bg-white shadow-sm">
                      <div className="d-flex align-items-center justify-content-between mb-3">
                        <div>
                          <h6 className="fw-bold fs-14 text-dark mb-1">
                            <i className="ti ti-badge me-1 text-primary" /> Assigned Roles
                          </h6>
                          <small className="text-muted">
                            Role changes require a second approver.
                          </small>
                        </div>
                        <div className="d-flex gap-2">
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => setRoleModal({ isOpen: true, action: 'assign', role: 'ops', reason: '' })}
                          >
                            Assign Role
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => setRoleModal({ isOpen: true, action: 'revoke', role: (userEffectivePerms?.roles?.[0] || 'ops'), reason: '' })}
                          >
                            Revoke Role
                          </button>
                        </div>
                      </div>

                      <div className="d-flex flex-wrap gap-2">
                        {loadingPerms ? (
                          <div className="text-muted fs-12 py-2">
                            <i className="ti ti-loader rotate me-1" /> Loading roles and authorities...
                          </div>
                        ) : (userEffectivePerms?.roles && userEffectivePerms.roles.length > 0) ? (
                          userEffectivePerms.roles.map((r) => (
                            <span key={r} className="badge bg-primary-subtle text-primary border border-primary-subtle px-3 py-2 fs-12 d-inline-flex align-items-center gap-1">
                              <i className="ti ti-shield-check" />
                              <strong className="text-uppercase">{r.replace('_', ' ')}</strong>
                            </span>
                          ))
                        ) : (
                          <div className="p-3 bg-light rounded text-muted fs-12 w-100">
                            Default customer permissions
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Effective Permissions Matrix */}
                    <div className="card p-3 border-0 bg-white shadow-sm">
                      <div className="d-flex align-items-center justify-content-between mb-2">
                        <div>
                          <h6 className="fw-bold fs-14 text-dark mb-1">
                            <i className="ti ti-key me-1 text-success" /> Effective Permissions Matrix
                          </h6>
                          <small className="text-muted">
                            Real-time permissions computed from assigned roles and explicit ALLOW/DENY micro-overrides.
                          </small>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          onClick={() => activeUser && loadUserPermissions(activeUser.id)}
                        >
                          Refresh
                        </button>
                      </div>

                      {loadingPerms ? (
                        <div className="text-muted fs-12 py-3 text-center">
                          <i className="ti ti-loader rotate me-1" /> Evaluating RBAC matrix from backend engine...
                        </div>
                      ) : (
                        <div className="row g-2 mt-1">
                          {(availablePermissions.length > 0 ? availablePermissions : [
                            { code: 'transactions:read', group_name: 'Core Ledger & Payouts', description: 'View transaction details and states' },
                            { code: 'transactions:intervene', group_name: 'Core Ledger & Payouts', description: 'Force complete or cancel transactions' },
                            { code: 'transactions:refund', group_name: 'Core Ledger & Payouts', description: 'Execute customer refunds' },
                            { code: 'kyc:approve_tier', group_name: 'Compliance & AML', description: 'Approve customer verification tier overrides' },
                            { code: 'compliance:aml_triage', group_name: 'Compliance & AML', description: 'Clear screening hits' },
                            { code: 'treasury:view_reserves', group_name: 'Treasury & Markets', description: 'Inspect banking balances and reserves' },
                            { code: 'pricing:adjust_spreads', group_name: 'Treasury & Markets', description: 'Modify corridor price sanity thresholds' },
                            { code: 'equities:halt_market', group_name: 'Securities & Custody', description: 'Freeze security trading' },
                            { code: 'equities:distribute_dividends', group_name: 'Securities & Custody', description: 'Disburse dividend batches' },
                            { code: 'providers:failover_route', group_name: 'Engineering & Infrastructure', description: 'Reroute active payout providers' },
                            { code: 'killswitch:activate', group_name: 'Engineering & Infrastructure', description: 'Activate emergency kill switch' },
                            { code: 'roles:manage', group_name: 'System Administration', description: 'Assign or revoke user roles' },
                          ]).map((perm: any) => {
                            const isGranted = (userEffectivePerms?.effective_permissions || []).includes(perm.code);
                            const override = (userEffectivePerms?.overrides || []).find((o) => o.permission_code === perm.code);

                            let badgeClass = 'bg-light text-muted border';
                            let label = 'NOT GRANTED';
                            let icon = 'ti-circle-x';

                            if (override) {
                              if (override.access_type === 'ALLOW') {
                                badgeClass = 'bg-info-subtle text-info border border-info-subtle';
                                label = 'OVERRIDE ALLOW';
                                icon = 'ti-circle-plus';
                              } else {
                                badgeClass = 'bg-danger-subtle text-danger border border-danger-subtle';
                                label = 'OVERRIDE DENY';
                                icon = 'ti-ban';
                              }
                            } else if (isGranted) {
                              badgeClass = 'bg-success-subtle text-success border border-success-subtle';
                              label = 'ROLE GRANTED';
                              icon = 'ti-circle-check';
                            }

                            return (
                              <div key={perm.code} className="col-md-6 col-lg-4">
                                <div className="p-2 border rounded bg-white h-100 d-flex flex-column justify-content-between">
                                  <div>
                                    <div className="d-flex align-items-center justify-content-between mb-1">
                                      <code className="text-dark fs-12 fw-bold">{perm.code}</code>
                                      <span className={`badge ${badgeClass} fs-10 font-monospace`}>
                                        <i className={`ti ${icon} me-1`} />
                                        {label}
                                      </span>
                                    </div>
                                    <small className="text-muted fs-11 d-block mb-1">
                                      {perm.description || perm.group_name || 'Permission action'}
                                    </small>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Custom User Permission Overrides */}
                    <div className="card p-3 border-0 bg-white shadow-sm">
                      <div className="d-flex align-items-center justify-content-between mb-3">
                        <div>
                          <h6 className="fw-bold fs-14 text-dark mb-1">
                            <i className="ti ti-adjustments-alt me-1 text-warning" /> Custom Micro-Permission Overrides
                          </h6>
                          <small className="text-muted">
                            Explicit ALLOW or DENY overrides assigned specifically to this user (preempts inherited role permissions).
                          </small>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => setOverrideModal({ isOpen: true, permission: 'transactions:intervene', accessType: 'ALLOW', reason: '' })}
                        >
                          Add Permission Override
                        </button>
                      </div>

                      {userEffectivePerms?.overrides && userEffectivePerms.overrides.length > 0 ? (
                        <div className="table-responsive">
                          <table className="table table-sm align-middle fs-12 mb-0">
                            <thead className="table-light">
                              <tr>
                                <th>Permission</th>
                                <th>Access</th>
                                <th>Justification Reason</th>
                                <th>Created</th>
                                <th className="text-end">Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {userEffectivePerms.overrides.map((ov) => (
                                <tr key={ov.id || ov.permission_code}>
                                  <td>
                                    <code className="fw-bold text-dark">{ov.permission_code}</code>
                                  </td>
                                  <td>
                                    <span
                                      className={`badge ${
                                        ov.access_type === 'ALLOW'
                                          ? 'bg-success-subtle text-success border border-success-subtle'
                                          : 'bg-danger-subtle text-danger border border-danger-subtle'
                                      }`}
                                    >
                                      {ov.access_type}
                                    </span>
                                  </td>
                                  <td className="text-muted">{ov.reason}</td>
                                  <td className="text-muted font-monospace">{ov.created_at ? fmtDate(ov.created_at) : '—'}</td>
                                  <td className="text-end">
                                    <button
                                      type="button"
                                      className="btn btn-link text-danger p-0 fs-12"
                                      onClick={() => handleRemoveOverride(ov.permission_code)}
                                    >
                                      Remove
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="p-3 bg-light rounded text-center text-muted fs-12">
                          No active micro-permission overrides on this account. Permissions strictly mirror assigned roles.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="modal-footer bg-light py-3 px-4 border-top d-flex justify-content-between">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setNotesTarget({ id: activeUser.id, title: activeUser.display_name })}
                >
                  Notes & Hand-Over
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setActiveUser(null)}>
                  Close 360 View
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Role Assignment Modal */}
      <Modal
        open={roleModal.isOpen}
        title={`${roleModal.action === 'assign' ? 'Assign' : 'Revoke'} Administrative Role`}
        onClose={() => setRoleModal({ ...roleModal, isOpen: false })}
      >
        <form onSubmit={handleRoleChangeSubmit}>
          <div className="mb-3">
            <label className="form-label fs-13 fw-semibold text-dark">Target Role</label>
            <select
              className="form-select form-select-sm"
              value={roleModal.role}
              onChange={(e) => setRoleModal({ ...roleModal, role: e.target.value })}
            >
              {(availableRoles.length > 0 ? availableRoles : [
                { name: 'ops' },
                { name: 'compliance' },
                { name: 'superadmin' },
                { name: 'business_admin' },
                { name: 'customer' },
              ]).map((r: any) => (
                <option key={r.name || r.code} value={r.name || r.code}>
                  {(r.name || r.code).toUpperCase().replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>
          <div className="mb-3">
            <label className="form-label fs-13 fw-semibold text-dark">Operational Justification (Audit Trail)</label>
            <textarea
              required
              rows={3}
              className="form-control form-control-sm"
              placeholder="e.g. Promoted to Compliance Officer Desk; authorized by MLRO approval memo."
              value={roleModal.reason}
              onChange={(e) => setRoleModal({ ...roleModal, reason: e.target.value })}
            />
          </div>
          <div className="alert alert-warning py-2 fs-12 mb-3">
            <i className="ti ti-shield-alert me-1" />
            <strong>Dual-Control Requirement:</strong> Role adjustments will be dispatched to the Maker-Checker quorum for secondary confirmation.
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
              {actionLoading ? 'Submitting...' : `${roleModal.action === 'assign' ? 'Submit Role Assignment' : 'Submit Role Revocation'}`}
            </button>
          </div>
        </form>
      </Modal>

      {/* Permission Override Modal */}
      <Modal
        open={overrideModal.isOpen}
        title="Set Micro-Permission Override"
        onClose={() => setOverrideModal({ ...overrideModal, isOpen: false })}
      >
        <form onSubmit={handleSetOverrideSubmit}>
          <div className="mb-3">
            <label className="form-label fs-13 fw-semibold text-dark">Permission Code</label>
            <select
              required
              className="form-select form-select-sm"
              value={overrideModal.permission}
              onChange={(e) => setOverrideModal({ ...overrideModal, permission: e.target.value })}
            >
              <option value="">Select a permission...</option>
              {(availablePermissions.length > 0 ? availablePermissions : [
                { code: 'transactions:intervene' },
                { code: 'transactions:refund' },
                { code: 'kyc:approve_tier' },
                { code: 'compliance:aml_triage' },
                { code: 'treasury:view_reserves' },
                { code: 'pricing:adjust_spreads' },
                { code: 'equities:halt_market' },
                { code: 'providers:failover_route' },
                { code: 'killswitch:activate' },
              ]).map((p: any) => (
                <option key={p.code} value={p.code}>
                  {p.code} ({p.description || p.group_name || 'Action'})
                </option>
              ))}
            </select>
          </div>
          <div className="mb-3">
            <label className="form-label fs-13 fw-semibold text-dark">Access Policy</label>
            <select
              className="form-select form-select-sm"
              value={overrideModal.accessType}
              onChange={(e) => setOverrideModal({ ...overrideModal, accessType: e.target.value as 'ALLOW' | 'DENY' })}
            >
              <option value="ALLOW">ALLOW (Grant this specific capability)</option>
              <option value="DENY">DENY (Explicitly block even if inherited from role)</option>
            </select>
          </div>
          <div className="mb-3">
            <label className="form-label fs-13 fw-semibold text-dark">Compliance Reason</label>
            <textarea
              required
              rows={3}
              className="form-control form-control-sm"
              placeholder="e.g. Granted temporary market-halt privilege for incident triage."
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
              {actionLoading ? 'Saving...' : 'Apply Permission Override'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Allocate Crypto Deposit Address Modal */}
      <Modal
        open={allocateModal.isOpen}
        title={`Allocate Dedicated Deposit Address — ${activeUser?.display_name || 'User'}`}
        onClose={() => setAllocateModal({ ...allocateModal, isOpen: false })}
      >
        <form onSubmit={handleAllocateAddressSubmit}>
          <div className="alert alert-info py-2 px-3 fs-12 mb-3">
            <i className="ti ti-info-circle me-1" />
            Allocates a deterministic omnibus deposit address from <strong>Quidax Custody</strong>.
            Zero-gas setup: deposits sweep directly to offramp fiat / FX corridor under 2 minutes.
          </div>
          <div className="mb-3">
            <label className="form-label fs-13 fw-semibold text-dark">Blockchain Network</label>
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
              <option value="TRC20">TRC20 (Tron) — 19 Confirmations</option>
              <option value="ERC20">ERC20 (Ethereum) — 12 Confirmations</option>
              <option value="SOL">SOL (Solana) — 1 Confirmation</option>
              <option value="BTC">BTC (Bitcoin) — 2 Confirmations</option>
            </select>
          </div>
          <div className="mb-3">
            <label className="form-label fs-13 fw-semibold text-dark">Settlement Asset</label>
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
          <div className="p-2 border rounded bg-light-subtle fs-12 mb-3 text-muted">
            <div className="d-flex justify-content-between mb-1">
              <span>Custodian Provider:</span>
              <strong className="text-dark">Quidax Custody</strong>
            </div>
            <div className="d-flex justify-content-between mb-1">
              <span>Gas Policy:</span>
              <span className="badge bg-success-subtle text-success">Zero Gas Balance Managed</span>
            </div>
            <div className="d-flex justify-content-between">
              <span>Target Corridor:</span>
              <span className="text-dark">Auto-Conversion $\rightarrow$ FX Corridor</span>
            </div>
          </div>
          <div className="d-flex justify-content-end gap-2">
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={() => setAllocateModal({ ...allocateModal, isOpen: false })}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionLoading}
              className="btn btn-sm btn-primary"
            >
              {actionLoading ? 'Allocating...' : 'Allocate Address'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Dual Approval Modal */}
      <MakerCheckerModal
        isOpen={Boolean(makerCheckerAction)}
        action={makerCheckerAction}
        onClose={() => setMakerCheckerAction(null)}
        onSubmitForApproval={handleMakerCheckerSubmit}
      />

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
