'use client';

import { useCallback, useEffect, useMemo, useState, FormEvent } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Card, EmptyState, Modal, MoreActions, PageHeader, AvatarInitials } from '@/components/ui';
import { DateRangeFilter } from '@/components/DateRangeFilter';
import { DateRange, EMPTY_DATE_RANGE, appendDateParams, inDateRange } from '@/lib/dateFilter';
import { useToast } from '@/components/Toast';
import { StaffOperationsAnalyticsView } from '@/components/admin/staff/StaffOperationsAnalyticsView';

interface StaffRecord {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  department: string;
  title?: string;
  avatar_url?: string;
  roles: string[];
  status: string;
  mfa_configured: boolean;
  mfa_method?: string;
  last_login_at: string;
  created_at?: string;
}

export default function AdminStaffPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'roster' | 'analytics'>('roster');

  const [staffList, setStaffList] = useState<StaffRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Search and Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateRange, setDateRange] = useState<DateRange>(EMPTY_DATE_RANGE);

  // Role Edit Modal
  const [roleEditStaff, setRoleEditStaff] = useState<StaffRecord | null>(null);
  const [roleAction, setRoleAction] = useState<'assign' | 'revoke'>('assign');
  const [selectedRole, setSelectedRole] = useState('ops');
  const [roleReason, setRoleReason] = useState('');
  const [submittingRole, setSubmittingRole] = useState(false);

  const loadStaff = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    const params = new URLSearchParams();
    appendDateParams(params, dateRange);
    const qs = params.toString();
    api
      .get(`/admin/staff${qs ? `?${qs}` : ''}`)
      .then((res: any) => {
        const items = listOf<any>(res, 'staff', 'items').map((s: any) => ({
          ...s,
          full_name: s.full_name || s.email || 'Staff Member',
          email: s.email || '',
          department: s.department || '',
          roles: Array.isArray(s.roles) ? s.roles : [],
          status: s.status || 'active',
        }));
        setStaffList(items);
      })
      .catch((err: any) => {
        const msg = err?.payload?.error || err?.message || 'Could not load staff directory';
        setStaffList([]);
        setLoadError(msg);
        toast('error', msg);
      })
      .finally(() => setLoading(false));
  }, [dateRange, toast]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const filteredStaff = useMemo(() => {
    return staffList.filter((s) => {
      if (departmentFilter && s.department !== departmentFilter) return false;
      if (roleFilter && !(s.roles || []).includes(roleFilter)) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (!inDateRange(s.created_at || s.last_login_at, dateRange)) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches =
          (s.full_name || '').toLowerCase().includes(q) ||
          (s.email || '').toLowerCase().includes(q) ||
          (s.id || '').toLowerCase().includes(q) ||
          (s.title && s.title.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [staffList, departmentFilter, roleFilter, statusFilter, dateRange, searchQuery]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    staffList.forEach((s) => {
      if (s.department) set.add(s.department);
    });
    return Array.from(set);
  }, [staffList]);

  function submitRoleChange(e: FormEvent) {
    e.preventDefault();
    if (!roleEditStaff || !roleReason.trim()) return;
    setSubmittingRole(true);

    api
      .post(`/admin/users/${encodeURIComponent(roleEditStaff.id)}/roles/${roleAction}`, {
        role: selectedRole,
        reason: roleReason.trim(),
      })
      .then(() => {
        toast('success', `Role ${roleAction === 'assign' ? 'granted to' : 'revoked from'} ${roleEditStaff.full_name}`);
        setRoleEditStaff(null);
        setRoleReason('');
        loadStaff();
      })
      .catch((err: any) => {
        toast('error', err.message || 'Role change request failed');
      })
      .finally(() => setSubmittingRole(false));
  }

  return (
    <div className="container-fluid pb-5">
      <PageHeader
        title="Staff"
        actions={
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1 shadow-sm"
              onClick={loadStaff}
            >
              <i className="ti ti-refresh" /> Refresh
            </button>
            <MoreActions>
              <Link href="/admin/rbac" className="btn btn-primary btn-sm shadow-sm">
                Roles
              </Link>
              <Link href="/admin/audit-logs" className="btn btn-outline-secondary btn-sm">
                Audit log
              </Link>
            </MoreActions>
          </div>
        }
      />

      {/* Tabs */}
      <ul className="nav nav-tabs mb-4 border-bottom">
        <li className="nav-item">
          <button
            type="button"
            className={`nav-link fw-semibold px-3 py-2 border-0 border-bottom border-2 ${
              activeTab === 'roster' ? 'border-primary text-primary' : 'text-muted border-transparent'
            }`}
            onClick={() => setActiveTab('roster')}
          >
            Staff
          </button>
        </li>
        <li className="nav-item">
          <button
            type="button"
            className={`nav-link fw-semibold px-3 py-2 border-0 border-bottom border-2 ${
              activeTab === 'analytics' ? 'border-primary text-primary' : 'text-muted border-transparent'
            }`}
            onClick={() => setActiveTab('analytics')}
          >
            Analytics
          </button>
        </li>
      </ul>

      {activeTab === 'analytics' ? (
        <StaffOperationsAnalyticsView />
      ) : (
        /* Staff Roster Card */
        <div className="card border-0 shadow-sm rounded-3">
          {/* Filter Bar */}
          <div className="card-header bg-white border-bottom py-3 px-4">
          <div className="row g-2 align-items-center">
            <div className="col-12 col-lg-4">
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-white border-end-0">
                  <i className="ti ti-search text-muted" />
                </span>
                <input
                  type="text"
                  className="form-control border-start-0"
                  placeholder="Search staff by name, email, or ID…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setSearchQuery('')}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="col-6 col-lg-3">
              <select
                className="form-select form-select-sm"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-6 col-lg-2">
              <select
                className="form-select form-select-sm"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="">All Roles</option>
                <option value="superadmin">Superadmin</option>
                <option value="ops">Operations</option>
                <option value="compliance">Compliance</option>
                <option value="business_admin">Business Admin</option>
                <option value="customer">Customer</option>
              </select>
            </div>

            <div className="col-6 col-lg-2">
              <select
                className="form-select form-select-sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div className="col-12 col-lg-auto d-flex align-items-center gap-2 flex-wrap">
              <DateRangeFilter
                value={dateRange}
                ariaLabel="Filter staff by date"
                onChange={setDateRange}
              />
              {(searchQuery || departmentFilter || roleFilter || statusFilter || dateRange.from || dateRange.to) && (
                <button
                  type="button"
                  className="btn btn-sm btn-link text-decoration-none text-muted p-0 fs-12"
                  onClick={() => {
                    setSearchQuery('');
                    setDepartmentFilter('');
                    setRoleFilter('');
                    setStatusFilter('');
                    setDateRange(EMPTY_DATE_RANGE);
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Directory Table */}
        <div className="card-body p-0">
          {loadError && (
            <div className="alert alert-danger d-flex align-items-center justify-content-between gap-2 m-3 py-2 fs-13" role="alert">
              <span>{loadError}</span>
              <button type="button" className="btn btn-sm btn-outline-danger" onClick={loadStaff}>
                Retry
              </button>
            </div>
          )}
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 fs-13">
              <thead className="table-light fs-12 text-muted border-bottom">
                <tr>
                  <th className="ps-4">Staff Member</th>
                  <th>Department &amp; Title</th>
                  <th>Assigned Roles</th>
                  <th>MFA &amp; Security</th>
                  <th>Last Session</th>
                  <th>Status</th>
                  <th className="pe-4 text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-5">
                      <EmptyState
                        title="No staff members match the selected criteria"
                        hint="Try clearing the filters or searching by a different name."
                      />
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((s) => (
                    <tr key={s.id}>
                      <td className="ps-4">
                        <div className="d-flex align-items-center gap-2">
                          <AvatarInitials
                            text={s.full_name}
                            src={s.avatar_url}
                            size={34}
                            className="shadow-sm border flex-shrink-0"
                          />
                          <div>
                            <div className="fw-semibold text-dark">{s.full_name}</div>
                            <small className="text-muted font-monospace">{s.email}</small>
                          </div>
                        </div>
                      </td>

                      <td>
                        <div className="fw-medium text-dark">{s.department}</div>
                        <small className="text-muted fs-11">{s.title || 'Staff Member'}</small>
                      </td>

                      <td>
                        <div className="d-flex gap-1 flex-wrap">
                          {s.roles.map((r) => (
                            <span
                              key={r}
                              className="badge rounded-pill font-monospace fs-10"
                              style={{ backgroundColor: '#E2E8F0', color: '#334155' }}
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td>
                        <div className="d-flex align-items-center gap-1 text-success fs-12">
                          <i className="ti ti-shield-check" />
                          <span className="text-dark fs-11">{s.mfa_method || 'TOTP Enabled'}</span>
                        </div>
                      </td>

                      <td className="text-muted fs-11 font-monospace">
                        {fmtDate(s.last_login_at, true)}
                      </td>

                      <td>
                        <span
                          className={`badge rounded-pill fs-11 ${
                            s.status === 'active' ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'
                          }`}
                        >
                          {s.status.toUpperCase()}
                        </span>
                      </td>

                      <td className="pe-4 text-end">
                        <div className="d-flex align-items-center justify-content-end gap-1">
                          <Link
                            href={`/admin/staff/${encodeURIComponent(s.id.toLowerCase())}`}
                            className="btn btn-sm btn-outline-secondary py-1 px-2 fs-11"
                          >
                            View profile
                          </Link>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary py-1 px-2 fs-11"
                            onClick={() => {
                              setRoleEditStaff(s);
                              setRoleAction('assign');
                              setRoleReason('');
                            }}
                          >
                            Roles
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}

      {/* Role Assignment Modal */}
      {roleEditStaff && (
        <Modal
          title={`Modify Roles: ${roleEditStaff.full_name}`}
          open={true}
          onClose={() => setRoleEditStaff(null)}
        >
          <form onSubmit={submitRoleChange}>
            <div className="mb-3">
              <label className="form-label fs-12 fw-semibold text-muted">Action Type</label>
              <select
                className="form-select form-select-sm"
                value={roleAction}
                onChange={(e) => setRoleAction(e.target.value as 'assign' | 'revoke')}
              >
                <option value="assign">Assign New Role</option>
                <option value="revoke">Revoke Role Authority</option>
              </select>
            </div>

            <div className="mb-3">
              <label className="form-label fs-12 fw-semibold text-muted">Role Authority</label>
              <select
                className="form-select form-select-sm"
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
              >
                <option value="ops">Operations Desk</option>
                <option value="compliance">Compliance &amp; MLRO</option>
                <option value="superadmin">Superadmin</option>
                <option value="business_admin">Business Admin</option>
                <option value="customer">Customer</option>
              </select>
            </div>

            <div className="mb-3">
              <label className="form-label fs-12 fw-semibold text-muted">Maker-Checker Audit Justification</label>
              <textarea
                className="form-control form-control-sm"
                rows={3}
                placeholder="State regulatory or operational justification for role change…"
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                required
              />
            </div>

            <div className="d-flex justify-content-end gap-2">
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                onClick={() => setRoleEditStaff(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm shadow-sm"
                disabled={submittingRole}
              >
                {submittingRole ? 'Submitting…' : 'Submit for Maker-Checker'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
