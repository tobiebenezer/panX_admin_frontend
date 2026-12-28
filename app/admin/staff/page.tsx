'use client';

import { useCallback, useEffect, useMemo, useRef, useState, FormEvent } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Modal } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, appendDateParams, hasDateRange, inDateRange } from '@/lib/dateFilter';
import { useToast } from '@/components/Toast';
import { InternalNotesDrawer } from '@/components/admin/InternalNotesDrawer';
import { StaffOperationsAnalyticsView } from '@/components/admin/staff/StaffOperationsAnalyticsView';

type TabName = 'directory' | 'superadmin' | 'suspended' | 'analytics';
type DrawerTab = 'overview' | 'roles_permissions' | 'security' | 'activity';

interface StaffRecord {
  id: string;
  full_name: string;
  email: string;
  phone_number?: string;
  phone?: string;
  country_of_residence?: string;
  department?: string;
  title?: string;
  roles: string[];
  status: string;
  mfa_configured: boolean;
  mfa_method?: string;
  active_sessions?: number;
  last_login_at?: string;
  created_at?: string;
  restriction_reason?: string;
}

const DEFAULT_ROLES = ['superadmin', 'ops', 'compliance', 'treasury', 'support', 'admin'];
const STATUS_REASONS = [
  'Account reviewed by superadmin',
  'Suspected compromised credentials',
  'Role transition or offboarding',
  'Internal security investigation',
];

function formatRole(role: string): string {
  return role.replaceAll('_', ' ');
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
  const parts = String(name || 'S').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(name || 'S').slice(0, 2).toUpperCase();
}

function normalizeStaff(s: any): StaffRecord {
  return {
    ...s,
    id: String(s.id),
    full_name: s.full_name || s.display_name || s.email || 'Staff member',
    email: s.email || '',
    phone_number: s.phone_number || s.phone || '',
    country_of_residence: s.country_of_residence || '',
    department: s.department || '',
    title: s.title || '',
    roles: Array.isArray(s.roles) ? s.roles : [],
    status: s.status || 'active',
    mfa_configured: Boolean(s.mfa_configured),
    active_sessions: typeof s.active_sessions === 'number' ? s.active_sessions : undefined,
  };
}

export default function AdminStaffPage() {
  const { toast } = useToast();

  const [tab, setTab] = useState<TabName>('directory');
  const [staffList, setStaffList] = useState<StaffRecord[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [mfaFilter, setMfaFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);

  // Selected staff & slide-over drawer
  const [activeStaff, setActiveStaff] = useState<StaffRecord | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('overview');
  const [detailLoading, setDetailLoading] = useState(false);
  const detailReq = useRef(0);
  const staffReq = useRef(0);
  const permsReq = useRef(0);
  const activityReq = useRef(0);

  // Profile & status edit forms
  const [profileForm, setProfileForm] = useState({ full_name: '', phone_number: '' });
  const [statusForm, setStatusForm] = useState({
    status: 'active',
    reason: 'Account reviewed by superadmin',
  });
  const [actionLoading, setActionLoading] = useState(false);

  // RBAC catalogue & per-staff permissions
  const [availableRoles, setAvailableRoles] = useState<any[]>([]);
  const [availablePermissions, setAvailablePermissions] = useState<any[]>([]);
  const [staffPerms, setStaffPerms] = useState<{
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

  // Recent audit activity
  const [activityItems, setActivityItems] = useState<any[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);

  // Modals & notes drawer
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

  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);

  const loadStaff = useCallback(() => {
    const current = ++staffReq.current;
    setLoading(true);
    setLoadError(null);
    const params = new URLSearchParams();
    params.set('limit', '200');
    appendDateParams(params, dateRange);
    const qs = params.toString();
    api
      .get(`/admin/staff${qs ? `?${qs}` : ''}`)
      .then((res: any) => {
        if (current !== staffReq.current) return;
        const items = listOf<any>(res, 'staff', 'items').map(normalizeStaff);
        setStaffList(items);
        setTotalCount(typeof res?.total === 'number' ? res.total : items.length);
      })
      .catch((err: any) => {
        if (current !== staffReq.current) return;
        const msg = err?.payload?.error || err?.message || 'Could not load staff directory';
        setStaffList([]);
        setTotalCount(null);
        setLoadError(msg);
        toast('error', msg);
      })
      .finally(() => {
        if (current === staffReq.current) setLoading(false);
      });
  }, [dateRange, toast]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  useEffect(() => {
    api
      .get('/admin/rbac/roles')
      .then((res: any) => {
        const rList = res?.roles || res?.items || [];
        if (rList.length > 0) setAvailableRoles(rList);
      })
      .catch(() => {});

    api
      .get('/admin/rbac/permissions')
      .then((res: any) => {
        const pList = res?.permissions || res?.items || [];
        if (pList.length > 0) setAvailablePermissions(pList);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeStaff) return;
    setProfileForm({
      full_name: activeStaff.full_name || '',
      phone_number: activeStaff.phone_number || '',
    });
    setStatusForm({
      status: activeStaff.status || 'active',
      reason:
        activeStaff.restriction_reason && STATUS_REASONS.includes(activeStaff.restriction_reason)
          ? activeStaff.restriction_reason
          : STATUS_REASONS[0],
    });
    // Only reset forms when switching to a different staff member so hydration doesn't overwrite typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStaff?.id]);

  useEffect(() => {
    if (!activeStaff && !notesTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (notesTarget) {
        setNotesTarget(null);
        return;
      }
      if (!roleModal.isOpen && !overrideModal.isOpen) {
        setActiveStaff(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeStaff, notesTarget, roleModal.isOpen, overrideModal.isOpen]);

  const openStaffDrawer = useCallback((s: StaffRecord, initialTab: DrawerTab = 'overview') => {
    setActiveStaff(s);
    setDrawerTab(initialTab);
    setStaffPerms(null);
    setActivityItems([]);
    setActivityError(null);
    const current = ++detailReq.current;
    setDetailLoading(true);
    api
      .get(`/admin/users/${encodeURIComponent(s.id)}`)
      .then((res: any) => {
        if (current !== detailReq.current || !res || !res.id) return;
        setActiveStaff((prev) => {
          if (!prev || prev.id !== String(res.id)) return prev;
          return normalizeStaff({
            ...prev,
            ...res,
            roles: Array.isArray(res.roles) ? res.roles : prev.roles,
            active_sessions: typeof res.active_sessions === 'number' ? res.active_sessions : prev.active_sessions,
          });
        });
      })
      .catch(() => {
        // Keep row summary already shown in drawer
      })
      .finally(() => {
        if (current === detailReq.current) setDetailLoading(false);
      });
  }, []);

  const loadStaffPermissions = useCallback((userId: string) => {
    const current = ++permsReq.current;
    setLoadingPerms(true);
    api
      .get(`/admin/rbac/users/${encodeURIComponent(userId)}/permissions`)
      .then((res: any) => {
        if (current !== permsReq.current) return;
        setStaffPerms(res);
      })
      .catch(() => {
        if (current !== permsReq.current) return;
        setStaffPerms(null);
      })
      .finally(() => {
        if (current === permsReq.current) setLoadingPerms(false);
      });
  }, []);

  useEffect(() => {
    if (activeStaff && drawerTab === 'roles_permissions') {
      loadStaffPermissions(activeStaff.id);
    }
  }, [activeStaff?.id, drawerTab, loadStaffPermissions]);

  const loadStaffActivity = useCallback((userId: string) => {
    const current = ++activityReq.current;
    setLoadingActivity(true);
    setActivityError(null);
    api
      .get(`/admin/audit-logs?actor_id=${encodeURIComponent(userId)}&limit=25`)
      .then((res: any) => {
        if (current !== activityReq.current) return;
        setActivityItems(listOf<any>(res, 'items', 'logs'));
      })
      .catch((err: any) => {
        if (current !== activityReq.current) return;
        setActivityItems([]);
        setActivityError(err?.payload?.error || err?.message || 'Could not load activity log');
      })
      .finally(() => {
        if (current === activityReq.current) setLoadingActivity(false);
      });
  }, []);

  useEffect(() => {
    if (activeStaff && drawerTab === 'activity') {
      loadStaffActivity(activeStaff.id);
    }
  }, [activeStaff?.id, drawerTab, loadStaffActivity]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeStaff) return;
    const fullName = profileForm.full_name.trim();
    if (!fullName) {
      toast('error', 'Full name is required.');
      return;
    }
    setActionLoading(true);
    try {
      await api.put(`/admin/staff/${encodeURIComponent(activeStaff.id)}`, {
        full_name: fullName,
        phone_number: profileForm.phone_number.trim(),
      });
      const updated: StaffRecord = {
        ...activeStaff,
        full_name: fullName,
        phone_number: profileForm.phone_number.trim() || activeStaff.phone_number,
      };
      setActiveStaff(updated);
      setStaffList((prev) => prev.map((s) => (s.id === activeStaff.id ? updated : s)));
      setProfileForm({
        full_name: updated.full_name,
        phone_number: updated.phone_number || '',
      });
      toast('success', 'Staff profile updated.');
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Could not update staff profile');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeStaff) return;
    setActionLoading(true);
    try {
      const res: any = await api.post(`/admin/users/${encodeURIComponent(activeStaff.id)}/status`, {
        status: statusForm.status,
        reason: statusForm.reason,
      });
      if (res?.id && (res?.status === 'pending' || res?.status === 'pending_review')) {
        toast('success', `Status change submitted for approval (Ref ${res.id}).`);
      } else {
        const updated: StaffRecord = {
          ...activeStaff,
          status: statusForm.status,
          restriction_reason: statusForm.status !== 'active' ? statusForm.reason : undefined,
        };
        setActiveStaff(updated);
        setStaffList((prev) => prev.map((s) => (s.id === activeStaff.id ? updated : s)));
        toast('success', `Account status updated to ${statusLabel(statusForm.status)}.`);
      }
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to update status');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRevokeSessions = async () => {
    if (!activeStaff) return;
    if (!window.confirm(`Terminate all active sessions for ${activeStaff.full_name}?`)) return;
    setActionLoading(true);
    try {
      const res: any = await api.post(`/admin/users/${encodeURIComponent(activeStaff.id)}/revoke-sessions`, {});
      const revoked = typeof res?.revoked_sessions === 'number' ? res.revoked_sessions : 0;
      const updated: StaffRecord = { ...activeStaff, active_sessions: 0 };
      setActiveStaff(updated);
      setStaffList((prev) => prev.map((s) => (s.id === activeStaff.id ? updated : s)));
      toast('success', `Terminated ${revoked} active session${revoked === 1 ? '' : 's'}.`);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Could not revoke active sessions');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDisable2FA = async () => {
    if (!activeStaff) return;
    const reason =
      window.prompt(
        `Reason for disabling authenticator app (2FA) for ${activeStaff.full_name}:`,
        'Staff requested authenticator reset'
      ) || '';
    if (!reason.trim()) return;
    setActionLoading(true);
    try {
      const res: any = await api.post(`/admin/users/${encodeURIComponent(activeStaff.id)}/mfa/disable`, {
        reason: reason.trim(),
      });
      const updated: StaffRecord = { ...activeStaff, mfa_configured: false };
      setActiveStaff(updated);
      setStaffList((prev) => prev.map((s) => (s.id === activeStaff.id ? updated : s)));
      toast('success', `Authenticator app MFA disabled (${res?.removed_methods ?? 0} removed).`);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Could not disable 2FA');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!activeStaff) return;
    const pwd = window.prompt(
      `Enter a temporary password (minimum 8 characters) for ${activeStaff.full_name || activeStaff.email}:`
    );
    if (pwd === null) return;
    if (pwd.trim().length < 8) {
      toast('error', 'Temporary password must be at least 8 characters.');
      return;
    }
    setActionLoading(true);
    try {
      await api.post(`/admin/users/${encodeURIComponent(activeStaff.id)}/password-reset`, {
        new_password: pwd.trim(),
      });
      const updated: StaffRecord = { ...activeStaff, active_sessions: 0 };
      setActiveStaff(updated);
      setStaffList((prev) => prev.map((s) => (s.id === activeStaff.id ? updated : s)));
      toast('success', 'Password reset successfully and active sessions revoked.');
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to reset password');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRoleChangeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeStaff || !roleModal.role || !roleModal.reason.trim()) return;
    setActionLoading(true);
    try {
      const res: any = await api.post(`/admin/users/${encodeURIComponent(activeStaff.id)}/roles/${roleModal.action}`, {
        role: roleModal.role,
        reason: roleModal.reason.trim(),
      });
      toast(
        'success',
        res?.status === 'pending_review' || res?.status === 'pending'
          ? `Role ${roleModal.action} request submitted for approval.`
          : `Role ${formatRole(roleModal.role)} updated.`
      );
      setRoleModal((prev) => ({ ...prev, isOpen: false, reason: '' }));
      loadStaffPermissions(activeStaff.id);
      loadStaff();
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to update staff role');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSetOverrideSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeStaff || !overrideModal.permission || !overrideModal.reason.trim()) return;
    setActionLoading(true);
    try {
      await api.post(`/admin/rbac/users/${encodeURIComponent(activeStaff.id)}/overrides`, {
        permission: overrideModal.permission,
        access_type: overrideModal.accessType,
        reason: overrideModal.reason.trim(),
      });
      toast('success', `Permission override (${overrideModal.accessType}) saved for ${overrideModal.permission}`);
      setOverrideModal((prev) => ({ ...prev, isOpen: false, reason: '', permission: '' }));
      loadStaffPermissions(activeStaff.id);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to set permission override');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemoveOverride = async (permissionCode: string) => {
    if (!activeStaff) return;
    if (!confirm(`Remove the permission override for ${permissionCode}?`)) return;
    try {
      await api.delete(
        `/admin/rbac/users/${encodeURIComponent(activeStaff.id)}/overrides/${encodeURIComponent(permissionCode)}`
      );
      toast('success', `Permission override removed for ${permissionCode}`);
      loadStaffPermissions(activeStaff.id);
    } catch (err: any) {
      toast('error', err?.payload?.error || err?.message || 'Failed to remove permission override');
    }
  };

  // Pulse metrics derived from live loaded directory
  const pulse = useMemo(() => {
    let active = 0;
    let mfa = 0;
    let suspended = 0;
    for (const s of staffList) {
      if (s.status === 'active') active++;
      if (s.mfa_configured) mfa++;
      if (s.status === 'suspended' || s.status === 'frozen') suspended++;
    }
    return { total: totalCount ?? staffList.length, active, mfa, suspended };
  }, [staffList, totalCount]);

  const roleOptions = useMemo(() => {
    const names = new Set<string>(DEFAULT_ROLES);
    for (const r of availableRoles) {
      const code = r?.name || r?.code;
      if (code) names.add(String(code));
    }
    for (const s of staffList) {
      for (const r of s.roles) names.add(r);
    }
    return Array.from(names).sort();
  }, [availableRoles, staffList]);

  const assignedRoles = useMemo(() => {
    if (staffPerms?.roles?.length) return staffPerms.roles;
    return activeStaff?.roles || [];
  }, [staffPerms?.roles, activeStaff?.roles]);

  const roleModalOptions = roleModal.action === 'revoke' ? assignedRoles : roleOptions;

  const filteredStaff = useMemo(() => {
    return staffList.filter((s) => {
      if (tab === 'superadmin' && !s.roles.includes('superadmin')) return false;
      if (tab === 'suspended' && s.status !== 'suspended' && s.status !== 'frozen') return false;
      if (roleFilter && !s.roles.includes(roleFilter)) return false;
      if (mfaFilter === 'enabled' && !s.mfa_configured) return false;
      if (mfaFilter === 'disabled' && s.mfa_configured) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (!inDateRange(s.created_at || s.last_login_at, dateRange)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const phone = (s.phone_number || '').replaceAll(' ', '');
        const matches =
          (s.full_name || '').toLowerCase().includes(q) ||
          (s.email || '').toLowerCase().includes(q) ||
          phone.includes(q.replaceAll(' ', '')) ||
          (s.id || '').toLowerCase().includes(q) ||
          (s.department || '').toLowerCase().includes(q) ||
          (s.title || '').toLowerCase().includes(q) ||
          s.roles.some((r) => r.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [staffList, tab, roleFilter, mfaFilter, statusFilter, dateRange, searchQuery]);

  const hasFilters = Boolean(searchQuery || roleFilter || mfaFilter || statusFilter || hasDateRange(dateRange));

  const resetFilters = () => {
    setSearchQuery('');
    setRoleFilter('');
    setMfaFilter('');
    setStatusFilter('');
    setDateRange(EMPTY_DATE_RANGE);
  };

  return (
    <div className="customers-desk">
      <header className="customers-head">
        <h1>Staff</h1>
        <div className="customers-head-actions">
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
            onClick={loadStaff}
            disabled={loading}
          >
            <i className="ti ti-refresh" aria-hidden="true" /> Refresh
          </button>
          <Link href="/admin/rbac" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1">
            <i className="ti ti-shield-lock" aria-hidden="true" /> Roles &amp; permissions
          </Link>
        </div>
      </header>

      {/* Deep Forest Staff Pulse Strip */}
      <nav className="customers-pulse" aria-label="Staff overview">
        <button
          type="button"
          className="customers-pulse-item"
          aria-pressed={tab === 'directory' && !statusFilter && !mfaFilter && !roleFilter}
          onClick={() => {
            setTab('directory');
            setStatusFilter('');
            setMfaFilter('');
            setRoleFilter('');
          }}
        >
          <span className="customers-pulse-label">Total staff</span>
          <strong className="customers-pulse-value">{loading && staffList.length === 0 ? '...' : pulse.total}</strong>
        </button>
        <button
          type="button"
          className="customers-pulse-item"
          aria-pressed={tab === 'directory' && statusFilter === 'active'}
          onClick={() => {
            setTab('directory');
            setStatusFilter(statusFilter === 'active' ? '' : 'active');
            setMfaFilter('');
          }}
        >
          <span className="customers-pulse-label">Active</span>
          <strong className="customers-pulse-value">{loading && staffList.length === 0 ? '...' : pulse.active}</strong>
        </button>
        <button
          type="button"
          className="customers-pulse-item"
          aria-pressed={tab === 'directory' && mfaFilter === 'enabled'}
          onClick={() => {
            setTab('directory');
            setMfaFilter(mfaFilter === 'enabled' ? '' : 'enabled');
            setStatusFilter('');
          }}
        >
          <span className="customers-pulse-label">MFA protected</span>
          <strong className="customers-pulse-value">{loading && staffList.length === 0 ? '...' : pulse.mfa}</strong>
        </button>
        <button
          type="button"
          className="customers-pulse-item"
          aria-pressed={tab === 'suspended'}
          onClick={() => {
            setTab(tab === 'suspended' ? 'directory' : 'suspended');
            setStatusFilter('');
            setMfaFilter('');
          }}
        >
          <span className="customers-pulse-label">Suspended</span>
          <strong className="customers-pulse-value">{loading && staffList.length === 0 ? '...' : pulse.suspended}</strong>
        </button>
      </nav>

      {/* Main Staff Sheet */}
      <section className="customers-sheet">
        <div className="customers-bar">
          <div className="customers-tabs" role="tablist" aria-label="Staff views">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'directory'}
              className="customers-tab"
              onClick={() => setTab('directory')}
            >
              All staff
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'superadmin'}
              className="customers-tab"
              onClick={() => setTab('superadmin')}
            >
              Superadmins
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'suspended'}
              className="customers-tab customers-tab-danger"
              onClick={() => setTab('suspended')}
            >
              Suspended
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
                  aria-label="Search staff"
                  placeholder="Search by email, name, or phone"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <select
                className="form-select customers-select"
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="">All roles</option>
                {roleOptions.map((r) => (
                  <option key={r} value={r}>
                    {formatRole(r)}
                  </option>
                ))}
              </select>
              <select
                className="form-select customers-select"
                aria-label="Filter by MFA status"
                value={mfaFilter}
                onChange={(e) => setMfaFilter(e.target.value)}
              >
                <option value="">All MFA</option>
                <option value="enabled">MFA active</option>
                <option value="disabled">No MFA</option>
              </select>
              <select
                className="form-select customers-select"
                aria-label="Filter by account status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
              <DateRangeFilter
                value={dateRange}
                ariaLabel="Filter staff by date"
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
          <StaffOperationsAnalyticsView />
        ) : (
          <>
            {loadError && (
              <div className="customers-error" role="alert">
                <span>{loadError}</span>
                <button type="button" className="btn btn-sm btn-outline-danger" onClick={loadStaff}>
                  Retry
                </button>
              </div>
            )}

            <div className="customers-table-wrap">
              <table className="customers-table">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Contact</th>
                    <th>Roles</th>
                    <th>Security</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {!filteredStaff.length ? (
                    <tr>
                      <td colSpan={6} className="customer-empty" role="status">
                        {loading ? 'Loading staff directory...' : loadError ? 'Unable to display staff.' : 'No staff members match your filters.'}
                      </td>
                    </tr>
                  ) : (
                    filteredStaff.map((s) => {
                      const isSuspended = s.status === 'suspended' || s.status === 'frozen';
                      const isSuperadmin = s.roles.includes('superadmin');
                      const roleText = s.roles.length > 0 ? s.roles.map(formatRole).join(', ') : 'No roles assigned';
                      const deptSub = [s.department, s.title].filter(Boolean).join(', ');
                      return (
                        <tr key={s.id} onClick={() => openStaffDrawer(s, 'overview')}>
                          <td data-label="Staff">
                            <div className="customer-cell-main">
                              <div
                                className={`customer-avatar ${
                                  isSuspended ? 'is-restricted' : isSuperadmin ? 'is-business' : ''
                                }`}
                                aria-hidden="true"
                              >
                                {initialsOf(s.full_name)}
                              </div>
                              <div>
                                <div className="customer-name-line">
                                  <span>{s.full_name}</span>
                                  {isSuperadmin && <span className="customer-kind">Superadmin</span>}
                                </div>
                                <div className="customer-sub">{s.email || s.id}</div>
                              </div>
                            </div>
                          </td>

                          <td data-label="Contact">
                            <div>{s.phone_number || 'No phone on file'}</div>
                            {s.country_of_residence && (
                              <div className="customer-sub">{String(s.country_of_residence).toUpperCase()}</div>
                            )}
                          </td>

                          <td data-label="Roles">
                            <div>{roleText}</div>
                            {deptSub && <div className="customer-sub">{deptSub}</div>}
                          </td>

                          <td data-label="Security">
                            <span className="customer-status">
                              <span className={`customer-dot ${s.mfa_configured ? 'is-good' : 'is-warn'}`} aria-hidden="true" />
                              {s.mfa_configured ? 'MFA active' : 'No MFA'}
                            </span>
                            <div className="customer-sub">
                              {typeof s.active_sessions === 'number'
                                ? `${s.active_sessions} active session${s.active_sessions === 1 ? '' : 's'}`
                                : s.last_login_at
                                ? `Last login ${fmtDate(s.last_login_at)}`
                                : 'Never signed in'}
                            </div>
                          </td>

                          <td data-label="Status">
                            <span className="customer-status">
                              <span className={`customer-dot ${statusTone(s.status)}`} aria-hidden="true" />
                              {statusLabel(s.status)}
                            </span>
                          </td>

                          <td data-label="Actions" onClick={(e) => e.stopPropagation()}>
                            <div className="customer-row-actions">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() => openStaffDrawer(s, 'overview')}
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                title="Internal notes"
                                aria-label={`Notes for ${s.full_name}`}
                                onClick={() => setNotesTarget({ id: s.id, title: s.full_name })}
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

      {/* 360 Staff Slide-Over Drawer */}
      {activeStaff && (
        <div
          className="customer-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Staff profile for ${activeStaff.full_name}`}
          onClick={() => setActiveStaff(null)}
        >
          <aside className="customer-drawer" onClick={(e) => e.stopPropagation()}>
            {(activeStaff.status === 'suspended' || activeStaff.status === 'frozen') && (
              <div className="customer-drawer-alert">
                <div>
                  <strong>Account suspended:</strong>{' '}
                  {activeStaff.restriction_reason || 'Admin access is currently paused.'}
                </div>
                <span className="fw-semibold">Suspended</span>
              </div>
            )}

            <header className="customer-drawer-head">
              <div className="customer-drawer-id">
                <div
                  className={`customer-avatar ${
                    activeStaff.status === 'suspended' || activeStaff.status === 'frozen'
                      ? 'is-restricted'
                      : activeStaff.roles.includes('superadmin')
                      ? 'is-business'
                      : ''
                  }`}
                >
                  {initialsOf(activeStaff.full_name)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h2>{activeStaff.full_name}</h2>
                  <button
                    type="button"
                    className="customer-copy-id"
                    title="Copy staff ID"
                    onClick={() => {
                      navigator.clipboard.writeText(activeStaff.id);
                      toast('info', 'Staff ID copied to clipboard.');
                    }}
                  >
                    <span>{activeStaff.email || activeStaff.id}</span>
                    <i className="ti ti-copy" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="customer-drawer-close"
                  aria-label="Close staff profile"
                  onClick={() => setActiveStaff(null)}
                >
                  <i className="ti ti-x" aria-hidden="true" />
                </button>
              </div>
            </header>

            <nav className="customer-drawer-tabs" role="tablist" aria-label="Staff details">
              {(
                [
                  ['overview', 'Overview'],
                  ['roles_permissions', 'Roles & access'],
                  ['security', 'Security & status'],
                  ['activity', 'Activity'],
                ] as Array<[DrawerTab, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === key}
                  onClick={() => setDrawerTab(key)}
                >
                  {label}
                </button>
              ))}
            </nav>

            <div className="customer-drawer-body">
              {drawerTab === 'overview' && (
                <>
                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Profile and standing</h3>
                      {detailLoading && <span className="customer-sub">Updating profile...</span>}
                    </div>
                    <div className="customer-kv-grid">
                      <dl className="customer-kv">
                        <div>
                          <dt>Full name</dt>
                          <dd>{activeStaff.full_name}</dd>
                        </div>
                        <div>
                          <dt>Email</dt>
                          <dd>{activeStaff.email || 'Not provided'}</dd>
                        </div>
                        <div>
                          <dt>Phone</dt>
                          <dd>{activeStaff.phone_number || 'Not provided'}</dd>
                        </div>
                        <div>
                          <dt>Country</dt>
                          <dd>{activeStaff.country_of_residence || 'Not set'}</dd>
                        </div>
                        <div>
                          <dt>Joined</dt>
                          <dd>{activeStaff.created_at ? fmtDate(activeStaff.created_at) : 'Unknown'}</dd>
                        </div>
                      </dl>

                      <dl className="customer-kv">
                        <div>
                          <dt>Account status</dt>
                          <dd>
                            <span className="customer-status">
                              <span className={`customer-dot ${statusTone(activeStaff.status)}`} aria-hidden="true" />
                              {statusLabel(activeStaff.status)}
                            </span>
                          </dd>
                        </div>
                        <div>
                          <dt>Authenticator MFA</dt>
                          <dd>{activeStaff.mfa_configured ? 'Configured' : 'Not configured'}</dd>
                        </div>
                        <div>
                          <dt>Active sessions</dt>
                          <dd>{typeof activeStaff.active_sessions === 'number' ? activeStaff.active_sessions : 'Unknown'}</dd>
                        </div>
                        <div>
                          <dt>Last login</dt>
                          <dd>{activeStaff.last_login_at ? fmtDate(activeStaff.last_login_at) : 'Never'}</dd>
                        </div>
                        <div>
                          <dt>Assigned roles</dt>
                          <dd>{activeStaff.roles.length > 0 ? activeStaff.roles.map(formatRole).join(', ') : 'None'}</dd>
                        </div>
                      </dl>
                    </div>
                  </section>

                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Edit staff profile</h3>
                    </div>
                    <form onSubmit={handleSaveProfile} className="d-flex flex-column gap-3">
                      <div className="customer-kv-grid">
                        <div>
                          <label htmlFor="staff-edit-name" className="form-label mb-1">Full name</label>
                          <input
                            id="staff-edit-name"
                            type="text"
                            className="form-control form-control-sm"
                            value={profileForm.full_name}
                            onChange={(e) => setProfileForm((prev) => ({ ...prev, full_name: e.target.value }))}
                            maxLength={160}
                            required
                          />
                        </div>
                        <div>
                          <label htmlFor="staff-edit-phone" className="form-label mb-1">Phone number</label>
                          <input
                            id="staff-edit-phone"
                            type="tel"
                            className="form-control form-control-sm"
                            placeholder="+234 800 000 0000"
                            value={profileForm.phone_number}
                            onChange={(e) => setProfileForm((prev) => ({ ...prev, phone_number: e.target.value }))}
                            maxLength={40}
                          />
                        </div>
                      </div>
                      <div>
                        <button type="submit" disabled={actionLoading} className="btn btn-sm btn-primary">
                          {actionLoading ? 'Saving...' : 'Save profile'}
                        </button>
                      </div>
                    </form>
                  </section>
                </>
              )}

              {drawerTab === 'roles_permissions' && (
                <>
                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Assigned roles</h3>
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => {
                            const nextRole = roleOptions.find((r) => !assignedRoles.includes(r)) || 'ops';
                            setRoleModal({ isOpen: true, action: 'assign', role: nextRole, reason: '' });
                          }}
                        >
                          Assign role
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          disabled={assignedRoles.length === 0}
                          onClick={() =>
                            setRoleModal({
                              isOpen: true,
                              action: 'revoke',
                              role: assignedRoles[0] || '',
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
                    ) : (staffPerms?.roles?.length || activeStaff.roles.length) ? (
                      <div className="d-flex flex-wrap gap-3">
                        {(staffPerms?.roles?.length ? staffPerms.roles : activeStaff.roles).map((r) => (
                          <span key={r} className="customer-status">
                            <span className="customer-dot is-good" aria-hidden="true" />
                            {formatRole(r)}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="customer-drawer-empty">No roles assigned to this account.</div>
                    )}
                  </section>

                  <section className="customer-section">
                    <div className="customer-section-head">
                      <h3>Effective permissions</h3>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() => activeStaff && loadStaffPermissions(activeStaff.id)}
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
                          const isGranted = (staffPerms?.effective_permissions || []).includes(perm.code);
                          const override = (staffPerms?.overrides || []).find((o) => o.permission_code === perm.code);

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
                    {staffPerms?.overrides?.length ? (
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
                          {staffPerms.overrides.map((ov) => (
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
                      <div className="customer-drawer-empty">No explicit overrides set for this staff member.</div>
                    )}
                  </section>
                </>
              )}

              {drawerTab === 'security' && (
                <div className="customer-ops-grid">
                  <section className="customer-op-block">
                    <h3>Account status</h3>
                    <p className="customer-op-desc">
                      Current status: {statusLabel(activeStaff.status)}. Suspending pauses console access.
                    </p>
                    <form onSubmit={handleSaveStatus} className="d-flex flex-column gap-2">
                      <div>
                        <label htmlFor="staff-status-select" className="form-label mb-1">Target status</label>
                        <select
                          id="staff-status-select"
                          className="form-select form-select-sm"
                          value={statusForm.status}
                          onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })}
                        >
                          <option value="active">Active (full access)</option>
                          <option value="suspended">Suspended (revoke access)</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="staff-status-reason" className="form-label mb-1">Reason</label>
                        <select
                          id="staff-status-reason"
                          className="form-select form-select-sm"
                          value={statusForm.reason}
                          onChange={(e) => setStatusForm({ ...statusForm, reason: e.target.value })}
                        >
                          <option value="Account reviewed by superadmin">Routine review or access restored</option>
                          <option value="Suspected compromised credentials">Suspected compromised credentials</option>
                          <option value="Role transition or offboarding">Role transition or offboarding</option>
                          <option value="Internal security investigation">Internal security investigation</option>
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
                    <h3>Security controls</h3>
                    <p className="customer-op-desc">
                      Manage active device sessions, authenticator MFA, and account recovery.
                    </p>
                    <div className="d-flex flex-column gap-2">
                      <button
                        type="button"
                        disabled={actionLoading}
                        className="btn btn-sm btn-outline-secondary text-start"
                        onClick={handleRevokeSessions}
                      >
                        Terminate active sessions
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        className="btn btn-sm btn-outline-secondary text-start"
                        onClick={handleDisable2FA}
                      >
                        Disable authenticator app (2FA)
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        className="btn btn-sm btn-outline-secondary text-start"
                        onClick={handleSendPasswordReset}
                      >
                        Set temporary password
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {drawerTab === 'activity' && (
                <section className="customer-section">
                  <div className="customer-section-head">
                    <h3>Recent audit activity</h3>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={() => activeStaff && loadStaffActivity(activeStaff.id)}
                    >
                      Refresh
                    </button>
                  </div>
                  {activityError && (
                    <div className="customers-error mb-3" role="alert">
                      <span>{activityError}</span>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        onClick={() => activeStaff && loadStaffActivity(activeStaff.id)}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {loadingActivity ? (
                    <div className="customer-drawer-empty">Loading activity log...</div>
                  ) : activityItems.length === 0 ? (
                    <div className="customer-drawer-empty">No recent audit events recorded for this staff member.</div>
                  ) : (
                    <table className="customer-inline-table">
                      <thead>
                        <tr>
                          <th>Action</th>
                          <th>Target</th>
                          <th>Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activityItems.map((item: any, idx: number) => (
                          <tr key={item.id || idx}>
                            <td className="fw-semibold">{String(item.action_type || item.action || 'Event').replaceAll('_', ' ')}</td>
                            <td className="customer-sub">
                              {[item.entity_type, item.entity_id].filter(Boolean).join(': ') || 'System'}
                            </td>
                            <td className="customer-sub">
                              {item.occurred_at || item.created_at || item.timestamp
                                ? fmtDate(item.occurred_at || item.created_at || item.timestamp, true)
                                : 'Unknown'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>
              )}
            </div>

            <footer className="customer-drawer-foot">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setNotesTarget({ id: activeStaff.id, title: activeStaff.full_name })}
              >
                Internal notes
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setActiveStaff(null)}>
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
            <label htmlFor="staff-role-target" className="form-label">Target role</label>
            <select
              id="staff-role-target"
              className="form-select form-select-sm"
              value={roleModal.role}
              onChange={(e) => setRoleModal({ ...roleModal, role: e.target.value })}
            >
              {roleModalOptions.map((r) => (
                <option key={r} value={r}>
                  {formatRole(r)}
                </option>
              ))}
            </select>
          </div>
          <div className="mb-3">
            <label htmlFor="staff-role-reason" className="form-label">Audit justification</label>
            <textarea
              id="staff-role-reason"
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
              disabled={actionLoading || !roleModal.role || !roleModal.reason.trim()}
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
            <label htmlFor="staff-override-perm" className="form-label">Permission code</label>
            <select
              id="staff-override-perm"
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
            <label htmlFor="staff-override-policy" className="form-label">Access policy</label>
            <select
              id="staff-override-policy"
              className="form-select form-select-sm"
              value={overrideModal.accessType}
              onChange={(e) => setOverrideModal({ ...overrideModal, accessType: e.target.value as 'ALLOW' | 'DENY' })}
            >
              <option value="ALLOW">Allow (grant this permission)</option>
              <option value="DENY">Deny (block even if granted by role)</option>
            </select>
          </div>
          <div className="mb-3">
            <label htmlFor="staff-override-reason" className="form-label">Reason</label>
            <textarea
              id="staff-override-reason"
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
