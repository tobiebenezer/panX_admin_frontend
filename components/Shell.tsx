'use client';

/* Application shell: Paces Bootstrap 5 sidebar + topbar + footer, with all behaviors
 * (theme, sidebar collapse/mobile offcanvas, notifications, user menu, search)
 * implemented natively via React state. */

import React, { Fragment, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api, listOf } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { CUSTOMER_NAV, ADMIN_NAV, DEV_NAV, BILL_NAV, isBillRoute, isDevRoute, investmentGroup, INVESTMENT_SIDEBAR, NavSection } from '@/lib/nav';
import { displayName, useUser, UserProvider, PaeUser } from '@/lib/auth';
import { AvatarInitials } from '@/components/ui';
import { CommandBarModal } from '@/components/admin/CommandBarModal';

const NOTIF_ICONS: Record<string, string> = {
  quote_created: 'ti-calculator',
  transaction_completed: 'ti-circle-check',
  transaction_failed: 'ti-circle-x',
  deposit_detected: 'ti-arrow-down-left',
  payout_sent: 'ti-send',
  payout_failed: 'ti-alert-circle',
  kyc_approved: 'ti-badge-check',
  kyc_rejected: 'ti-file-x',
  wallet_credited: 'ti-wallet',
  bill_payment_completed: 'ti-receipt',
  dispute_update: 'ti-scale',
};

interface Notif {
  id: string;
  type?: string;
  title?: string;
  subject?: string;
  body?: string;
  preview?: string;
  read_at?: string | null;
  created_at?: string;
}

function Brand({ home, compact }: { home: string; compact: boolean }) {
  return (
    <Link href={home} className="logo d-flex align-items-center gap-2 text-decoration-none py-1">
      <img
        src={compact ? '/branding/kobotap-symbol-color.svg' : '/branding/kobotap-wordmark-color.svg'}
        alt="Kobotap"
        style={{ height: 38, width: 'auto' }}
      />
    </Link>
  );
}

const workspaces = [
  { key: 'backoffice', href: '/admin', name: 'Backoffice', icon: 'briefcase', hint: 'Customers & ops' },
  { key: 'bills', href: '/admin/bills', name: 'Bill Payments', icon: 'receipt', hint: 'Payments & billers' },
  { key: 'investments', href: '/admin/investments', name: 'Investments', icon: 'chart-candle', hint: 'Portfolios & trading' },
  { key: 'dev', href: '/admin/observability', name: 'Dev Console', icon: 'terminal-2', hint: 'Systems & logs' },
] as const;

function WorkspacePicker({ home, compact, onSwitch }: {
  home: string; compact: boolean; onSwitch: () => void;
}) {
  const router = useRouter();
  const active = workspaces.find(item => item.href === home) ?? workspaces[0];
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const menu = panel.current!;
    const close = () => menu.hidePopover();
    const sync = () => setOpen(menu.matches(':popover-open'));
    menu.addEventListener('toggle', sync);
    window.addEventListener('resize', close);
    const scroller = trigger.current?.closest('.scrollbar');
    scroller?.addEventListener('scroll', close);
    return () => {
      menu.removeEventListener('toggle', sync);
      window.removeEventListener('resize', close);
      scroller?.removeEventListener('scroll', close);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !trigger.current?.contains(target) && !panel.current?.contains(target)) {
        panel.current?.hidePopover();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function openMenu() {
    const menu = panel.current!;
    const box = trigger.current!.getBoundingClientRect();
    const menuWidth = compact ? 276 : Math.min(Math.max(Math.round(box.width), 256), window.innerWidth - 24);
    const rawLeft = compact ? box.right + 12 : box.left;
    const left = Math.max(12, Math.min(rawLeft, window.innerWidth - menuWidth - 12));
    const top = compact ? Math.max(12, box.top) : box.bottom + 8;
    menu.style.width = `${menuWidth}px`;
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.maxHeight = `calc(100dvh - ${top + 12}px)`;
    menu.dataset.placement = compact ? 'side' : 'below';
    menu.showPopover();
    const current = menu.querySelector<HTMLElement>('[aria-current="page"]') ?? menu.querySelector<HTMLElement>('a');
    current?.focus({ preventScroll: true });
  }

  function toggle() {
    const menu = panel.current!;
    if (menu.matches(':popover-open')) return menu.hidePopover();
    openMenu();
  }

  return (
    <nav
      className="workspace-picker"
      aria-label="Workspaces"
      onKeyDown={event => {
        const menu = panel.current;
        const isOpen = Boolean(menu?.matches(':popover-open'));
        if (event.key === 'Escape' && isOpen) {
          event.stopPropagation();
          menu?.hidePopover();
          trigger.current?.focus();
          return;
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (!isOpen) return openMenu();
          const links = Array.from(menu!.querySelectorAll<HTMLAnchorElement>('a'));
          const index = links.indexOf(event.target as HTMLAnchorElement);
          links[(index + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length]?.focus();
          return;
        }
        if (isOpen && (event.key === 'Home' || event.key === 'End')) {
          event.preventDefault();
          const links = Array.from(menu!.querySelectorAll<HTMLAnchorElement>('a'));
          links[event.key === 'Home' ? 0 : links.length - 1]?.focus();
          return;
        }
        if (isOpen && !event.metaKey && !event.ctrlKey && !event.altKey) {
          const digit = Number(event.key);
          if (digit >= 1 && digit <= workspaces.length) {
            event.preventDefault();
            menu?.hidePopover();
            onSwitch();
            router.push(workspaces[digit - 1].href);
          }
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        onClick={toggle}
        className="workspace-trigger"
        data-workspace={active.key}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls="workspace-options"
        aria-label={`Switch workspace, current: ${active.name}`}
        title={compact ? `Switch workspace: ${active.name}` : undefined}
      >
        <span className="workspace-mark" data-workspace={active.key} aria-hidden="true">
          <i className={`ti ti-${active.icon}`} />
        </span>
        {!compact && (
          <>
            <span className="workspace-copy">
              <span className="workspace-name">{active.name}</span>
              <span className="workspace-hint">{active.hint}</span>
            </span>
            <i className="workspace-caret ti ti-selector" aria-hidden="true" />
          </>
        )}
      </button>
      <div id="workspace-options" popover="manual" className="workspace-options" ref={panel}>
        <div className="workspace-options-head">Switch workspace</div>
        <div className="workspace-options-list">
          {workspaces.map((item, idx) => (
            <Link
              key={item.href}
              href={item.href}
              className="workspace-option"
              data-workspace={item.key}
              aria-current={item === active ? 'page' : undefined}
              onClick={() => {
                panel.current?.hidePopover();
                onSwitch();
              }}
            >
              <span className="workspace-mark" data-workspace={item.key} aria-hidden="true">
                <i className={`ti ti-${item.icon}`} />
              </span>
              <span className="workspace-copy">
                <span className="workspace-name">{item.name}</span>
                <span className="workspace-hint">{item.hint}</span>
              </span>
              {item === active ? (
                <i className="workspace-check ti ti-check" aria-hidden="true" />
              ) : (
                <span className="workspace-key" aria-hidden="true">{idx + 1}</span>
              )}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}

function Sidebar({
  sections,
  pathname,
  onCloseMobile,
  compact,
  onExpand,
}: {
  sections: NavSection[];
  pathname: string;
  onCloseMobile: () => void;
  compact: boolean;
  onExpand: () => void;
}) {
  const current = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';

  const dev = sections === DEV_NAV;
  const investing = sections === INVESTMENT_SIDEBAR;
  const bills = sections === BILL_NAV;
  const home = dev ? '/admin/observability' : investing ? '/admin/investments' : bills ? '/admin/bills' : '/admin';
  const [expanded, setExpanded] = useState<string>();
  useEffect(() => {
    setExpanded(sections.flatMap(group => group.items).find(item =>
      item.children?.some(child => current === child.href || current.startsWith(child.href + '/')))?.id);
  }, [current, sections]);

  return (
    <aside className="sidenav-menu" id="workspace-sidebar">
      <div className="logo-box">
        <Brand home={sections === CUSTOMER_NAV ? '/' : home} compact={compact} />
        <button type="button" className="btn btn-icon btn-light d-lg-none ms-auto"
          aria-label="Close sidebar" onClick={onCloseMobile}>
          <i className="ti ti-x fs-20" aria-hidden="true" />
        </button>
      </div>

      <div className="scrollbar" data-simplebar>
        {sections !== CUSTOMER_NAV && (
          <WorkspacePicker home={home} compact={compact} onSwitch={onCloseMobile} />
        )}
        <ul className="side-nav">
          {sections.map((sec, secIdx) => (
            <Fragment key={sec.label || secIdx}>
              {secIdx > 0 && <li className="nav-divider" aria-hidden="true" />}
              {!compact && sec.label && <li className="side-nav-title">{sec.label}</li>}
              {sec.items.map((it, itIdx) => {
                if (it.children && it.children.length > 0) {
                  const itemId = it.id || `menu-${secIdx}-${itIdx}`;
                  const isAnyChildActive = it.children.some((c) => {
                    const cHref = c.href.length > 1 ? c.href.replace(/\/+$/, '') : c.href;
                    return current === cHref || current.startsWith(cHref + '/');
                  });
                  const isOpen = !compact && expanded === itemId;

                  return (
                    <li key={itemId} className={`side-nav-item ${isOpen ? 'menuopen' : ''}`}>
                      <button
                        type="button"
                        className={`side-nav-link w-100 text-start border-0 bg-transparent ${
                          isAnyChildActive ? 'active' : ''
                        }`}
                        title={compact ? it.label : undefined}
                        aria-label={it.label}
                        onClick={() => {
                          if (compact) onExpand();
                          setExpanded(isOpen ? undefined : itemId);
                        }}
                        aria-expanded={isOpen}
                      >
                        <span className="menu-icon">
                          <i className={`ti ${it.icon}`} />
                        </span>
                        <span className="menu-text">{it.label}</span>
                        {it.badge && (
                          <span className={it.badgeVariant || 'badge bg-primary'}>{it.badge}</span>
                        )}
                        <span className="menu-arrow" />
                      </button>

                      <div className={`collapse ${isOpen ? 'show' : ''}`}>
                        <ul className="sub-menu">
                          {it.children.map((sub) => {
                            const subHref = sub.href.length > 1 ? sub.href.replace(/\/+$/, '') : sub.href;
                            const isSubActive = current === subHref;
                            return (
                              <li key={sub.href} className="side-nav-item">
                                <Link
                                  href={sub.href}
                                  aria-current={isSubActive ? 'page' : undefined}
                                  className={`side-nav-link ${isSubActive ? 'active' : ''}`}
                                  onClick={onCloseMobile}
                                >
                                  <span className="menu-text">{sub.label}</span>
                                  {sub.badge && (
                                    <span className={sub.badgeVariant || 'badge bg-info-subtle text-info'}>
                                      {sub.badge}
                                    </span>
                                  )}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </li>
                  );
                }

                // Direct menu link
                const href = it.href || '#';
                const baseHref = href.length > 1 ? href.replace(/\/+$/, '') : href;
                const active = investing ? investmentGroup(current)?.label === it.label : bills || href === '/admin' ? current === baseHref : current === baseHref || current.startsWith(baseHref + '/');

                return (
                  <li key={it.href || it.label} className="side-nav-item">
                    <Link
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      title={compact ? it.label : undefined}
                      aria-label={it.label}
                      className={`side-nav-link ${active ? 'active' : ''}`}
                      onClick={onCloseMobile}
                    >
                      <span className="menu-icon">
                        <i className={`ti ${it.icon}`} />
                      </span>
                      <span className="menu-text">{it.label}</span>
                      {it.badge && (
                        <span className={it.badgeVariant || 'badge bg-primary'}>{it.badge}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </Fragment>
          ))}
        </ul>
      </div>
    </aside>
  );
}

function Notifications({
  open,
  onToggle,
  onClose,
}: {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Notif[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const dropRef = useRef<HTMLDivElement | null>(null);

  const fetchNotifs = useCallback(() => {
    setLoading(true);
    api
      .get<any>('/notifications?limit=8')
      .then((data) => {
        const arr: Notif[] = listOf<Notif>(data, 'notifications', 'items');
        setItems(arr);
        setUnreadCount(data.unread_count ?? arr.filter((n) => !n.read_at).length);
      })
      .catch(() => {
        setItems([]);
        setUnreadCount(0);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchNotifs();
    const interval = setInterval(fetchNotifs, 45_000);
    window.addEventListener('notifications-changed', fetchNotifs);
    return () => {
      clearInterval(interval);
      window.removeEventListener('notifications-changed', fetchNotifs);
    };
  }, [fetchNotifs]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    if (open) {
      document.addEventListener('click', handleClickOutside);
    }
    return () => document.removeEventListener('click', handleClickOutside);
  }, [open, onClose]);

  const markAllRead = async () => {
    try {
      await api.post('/notifications/read-all');
      setItems((prev) => prev.map((n) => ({ ...n, read_at: new Date().toISOString() })));
      setUnreadCount(0);
    } catch {}
  };

  const markOneRead = async (id: string) => {
    try {
      await api.patch(`/notifications/${encodeURIComponent(id)}/read`, { read: true });
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {}
  };

  return (
    <div className="dropdown position-relative notices" ref={dropRef}>
      <button
        type="button"
        className="topbar-link btn btn-link px-2 text-reset position-relative"
        onClick={onToggle}
        aria-label="Notifications" aria-expanded={open}
      >
        <i className="ti ti-bell fs-22" />
        {unreadCount > 0 && (
          <span className="badge bg-danger rounded-pill position-absolute top-0 end-0 translate-middle-y fs-10">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="dropdown-menu dropdown-menu-end show shadow-lg p-0"
          style={{
            position: 'absolute',
            inset: '0px 0px auto auto',
            transform: 'translate3d(0px, 46px, 0px)',
            width: 360,
            maxWidth: '90vw',
            zIndex: 1050,
          }}
        >
          <div className="p-3 border-bottom d-flex align-items-center justify-content-between bg-light rounded-top">
            <h6 className="m-0 fs-14 fw-bold">Notifications</h6>
            {unreadCount > 0 && (
              <button
                type="button"
                className="btn btn-link btn-sm p-0 fs-12 text-primary text-decoration-none"
                onClick={markAllRead}
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="overflow-y-auto" style={{ maxHeight: 380 }}>
            {loading && items.length === 0 ? (
              <div className="text-center py-4 text-muted fs-13">Loading notifications…</div>
            ) : items.length === 0 ? (
              <div className="text-center py-4 text-muted">
                <i className="ti ti-bell-off fs-24 d-block mb-1" />
                <span className="fs-13">No notifications</span>
              </div>
            ) : (
              items.map((n) => {
                const icon = NOTIF_ICONS[n.type || ''] || 'ti-bell';
                const isUnread = !n.read_at;
                return (
                  <button type="button"
                    key={n.id}
                    className={`w-100 text-start bg-transparent border-0 p-3 border-bottom d-flex align-items-start gap-3 text-reset text-decoration-none ${
                      isUnread ? 'bg-primary-subtle bg-opacity-25' : ''
                    }`}
                    style={{ cursor: 'pointer' }}
                    onClick={async () => {
                      if (isUnread) await markOneRead(n.id);
                      onClose();
                      router.push('/notifications');
                    }}
                  >
                    <div className="avatar-xs flex-shrink-0">
                      <span className={`avatar-title rounded-circle ${isUnread ? 'bg-primary text-white' : 'bg-light text-muted'}`}>
                        <i className={`ti ${icon} fs-16`} />
                      </span>
                    </div>
                    <div className="flex-grow-1 min-w-0">
                      <div className="d-flex align-items-center justify-content-between">
                        <span className={`fs-13 ${isUnread ? 'fw-bold text-dark' : 'text-muted'}`}>
                          {n.title || n.subject || 'Notice'}
                        </span>
                        {n.created_at && (
                          <small className="text-muted fs-11 flex-shrink-0 ms-2">
                            {fmtDate(n.created_at)}
                          </small>
                        )}
                      </div>
                      <p className="fs-12 text-muted mb-0 text-truncate">
                        {n.preview || n.body || ''}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="p-2 border-top text-center bg-light rounded-bottom">
            <Link
              href="/notifications"
              className="fs-12 fw-semibold text-primary text-decoration-none"
              onClick={onClose}
            >
              View all notification history
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function Splash() {
  return (
    <div className="d-flex align-items-center justify-content-center min-vh-100 bg-light">
      <div className="text-center">
        <div className="spinner-border text-primary mb-3" role="status" style={{ width: '2.5rem', height: '2.5rem' }}>
          <span className="visually-hidden">Loading…</span>
        </div>
        <div className="fs-13 text-muted fw-medium font-monospace">Loading…</div>
      </div>
    </div>
  );
}

function ShellInner({ kind, children }: { kind: 'customer' | 'admin'; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, ready, activeRole, setActiveRole, impersonatingUser, setImpersonatingUser } = useUser();

  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const compact = collapsed && !mobile;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [commandBarOpen, setCommandBarOpen] = useState(false);
  const roleMenuRef = useRef<HTMLDivElement | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  /* Restore persisted UI prefs */
  useEffect(() => {
    const savedTheme = (localStorage.getItem('pacesTheme') as 'light' | 'dark') || 'light';
    setTheme(savedTheme);
    document.documentElement.setAttribute('data-bs-theme', savedTheme);

    const savedSize = localStorage.getItem('pacesSidenavSize');
    const isCondensed = savedSize === 'condensed';
    setCollapsed(isCondensed);
  }, []);

  /* Listen to clicks outside user dropdown */
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!roleMenuRef.current?.contains(e.target as Node)) setRoleMenuOpen(false);
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  /* ⌘K shortcut listener */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setNotifOpen(false);
        setRoleMenuOpen(false);
        if (document.documentElement.classList.contains('sidebar-enable')) closeMobile();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandBarOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  /* Handle window resize for mobile offcanvas */
  useEffect(() => {
    const onResize = () => {
      setMobile(window.innerWidth < 992);
      if (window.innerWidth >= 992 && mobileOpen) {
        setMobileOpen(false);
        document.documentElement.classList.remove('sidebar-enable');
        document.body.style.overflow = '';
      }
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mobileOpen]);

  useEffect(() => {
    document.documentElement.setAttribute('data-sidenav-size', compact ? 'condensed' : 'default');
  }, [compact]);

  function toggleSidebar() {
    if (window.innerWidth < 992) {
      const nextMobile = !mobileOpen;
      setMobileOpen(nextMobile);
      if (nextMobile) {
        document.documentElement.classList.add('sidebar-enable');
        document.body.style.overflow = 'hidden';
      } else {
        document.documentElement.classList.remove('sidebar-enable');
        document.body.style.overflow = '';
      }
    } else {
      const nextCollapsed = !collapsed;
      setCollapsed(nextCollapsed);
      const size = nextCollapsed ? 'condensed' : 'default';
      localStorage.setItem('pacesSidenavSize', size);
    }
  }

  function closeMobile() {
    setMobileOpen(false);
    document.documentElement.classList.remove('sidebar-enable');
    document.body.style.overflow = '';
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-bs-theme', next);
    localStorage.setItem('pacesTheme', next);
    window.dispatchEvent(new Event('pae-theme'));
  }

  function logout() {
    api.post('/auth/logout').catch(() => {}).finally(() => {
      api.clearTokens();
      router.replace('/login');
    });
  }

  if (!ready) return <Splash />;

  const sections = kind === 'customer' ? CUSTOMER_NAV : isDevRoute(pathname || '') ? DEV_NAV :
    isBillRoute(pathname || '') ? BILL_NAV : investmentGroup(pathname || '') ? INVESTMENT_SIDEBAR : ADMIN_NAV;
  const name = displayName(user as PaeUser | null);
  const email = (user && (user.email || user.phone_number)) || '';

  return (
    <div className="wrapper">
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div className="offcanvas-backdrop fade show" onClick={closeMobile} style={{ zIndex: 1040 }} />
      )}

      {/* Sidenav Sidebar */}
      <Sidebar
        sections={sections}
        pathname={pathname || '/'}
        onCloseMobile={closeMobile}
        compact={compact}
        onExpand={toggleSidebar}
      />

      {/* Page Container wrapping topbar and content-page */}
      <div className="page-container">
        {/* Unified Sticky Header Container */}
        <div className="sticky-header-container">
          {process.env.NEXT_PUBLIC_API_MOCK === '1' && <div className="demo-bar">Demo mode</div>}

        {/* Impersonation Banner if active (6.4) */}
        {impersonatingUser && (
          <div className="bg-danger text-white px-3 py-2 fs-13 d-flex align-items-center justify-content-between shadow-sm">
            <div className="d-flex align-items-center gap-2">
              <i className="ti ti-eye-exclamation fs-18" />
              <span>
                <strong>IMPERSONATION ACTIVE:</strong> Viewing as <strong>{displayName(impersonatingUser)}</strong>.
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-light py-0 px-2 fw-semibold fs-12 text-danger"
              onClick={() => setImpersonatingUser(null)}
            >
              Exit
            </button>
          </div>
        )}

        {/* Topbar */}
        <header className="app-topbar">
          <div className="container-fluid topbar-menu">
            <div className="d-flex align-items-center gap-2">
              {/* Topbar Brand Logo for mobile */}
              <div className="logo-topbar d-lg-none">
                <Link href={kind === 'admin' ? '/admin' : '/'} className="d-flex align-items-center gap-2 text-decoration-none">
                  <img src="/branding/kobotap-wordmark-color.svg" alt="Kobotap" style={{ height: 24, width: 'auto' }} />
                </Link>
              </div>

              {/* Sidenav Toggle Button */}
              <button
                type="button"
                className="sidenav-toggle-button btn btn-light btn-icon"
                onClick={toggleSidebar}
                aria-controls="workspace-sidebar"
                aria-expanded={mobile ? mobileOpen : !compact}
                aria-label={mobile ? 'Open sidebar' : compact ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                <i aria-hidden="true" className={`ti fs-20 ${mobile ? 'ti-menu-2' : compact ? 'ti-layout-sidebar-left-expand' : 'ti-layout-sidebar-left-collapse'}`} />
              </button>

              <button type="button" className="workspace-search" aria-label="Search" onClick={() => setCommandBarOpen(true)}>
                <i className="ti ti-search" /><span>Search</span><kbd>Ctrl K</kbd>
              </button>
            </div>

            <div className="d-flex align-items-center gap-2">
              {/* Role Switcher for Least Privilege Preview */}
              {kind === 'admin' && process.env.NEXT_PUBLIC_API_MOCK === '1' && (
                <div className="dropdown position-relative d-none d-md-block" ref={roleMenuRef}>
                  <button
                    className="btn btn-sm btn-light border dropdown-toggle d-flex align-items-center gap-1 rounded-pill px-3 py-1 fs-12 text-secondary"
                    type="button"
                    aria-expanded={roleMenuOpen} onClick={() => setRoleMenuOpen(!roleMenuOpen)}
                  >
                    <i className="ti ti-user-shield text-muted" />
                    <span>{activeRole}</span>
                  </button>
                  {roleMenuOpen && (
                    <div
                      className="dropdown-menu dropdown-menu-end show shadow-sm fs-12 py-1 border"
                      style={{ position: 'absolute', zIndex: 1050, minWidth: 180 }}
                    >
                      <h6 className="dropdown-header text-uppercase fs-11 py-1 text-muted">Preview role</h6>
                      {['superadmin', 'operations', 'compliance', 'finance', 'engineering', 'leadership'].map((r) => (
                        <button
                          key={r}
                          type="button"
                          className={`dropdown-item d-flex align-items-center justify-content-between py-1 px-3 ${
                            activeRole === r ? 'active bg-light text-dark fw-bold' : ''
                          }`}
                          onClick={() => {
                            setActiveRole(r);
                            setRoleMenuOpen(false);
                          }}
                        >
                          <span>{r.charAt(0).toUpperCase() + r.slice(1)}</span>
                          {activeRole === r && <i className="ti ti-check fs-14 ms-2 text-success" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Dark/Light mode toggle */}
              <button
                type="button"
                className="topbar-link btn btn-link px-2 text-reset"
                onClick={toggleTheme}
                title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
              >
                <i className={`ti ${theme === 'dark' ? 'ti-sun' : 'ti-moon'} fs-22`} />
              </button>

              {/* Notifications */}
              <Notifications
                open={notifOpen}
                onToggle={() => setNotifOpen((v) => !v)}
                onClose={() => setNotifOpen(false)}
              />

              {/* User Profile */}
              <div className="dropdown position-relative" ref={userMenuRef}>
                <button
                  type="button"
                  className="topbar-link btn btn-link d-flex align-items-center gap-2 p-1 text-reset text-decoration-none"
                  aria-label="Account menu" aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                >
                  <AvatarInitials
                    text={name}
                    src={user?.avatar_url as string | undefined}
                    className="avatar-sm rounded-circle"
                  />
                  <div className="d-none d-lg-block text-start">
                    <span className="d-block fw-semibold fs-14">{name}</span>
                  </div>
                  <i className="ti ti-chevron-down fs-12 d-none d-lg-block text-muted ms-1" />
                </button>

                {menuOpen && (
                  <div
                    className="dropdown-menu dropdown-menu-end show shadow-lg py-2"
                    style={{
                      position: 'absolute',
                      inset: '0px 0px auto auto',
                      transform: 'translate3d(0px, 46px, 0px)',
                      minWidth: 220,
                      zIndex: 1050,
                    }}
                  >
                    <div className="px-3 py-2 border-bottom">
                      <h6 className="fs-13 fw-semibold m-0">{name}</h6>
                      <small className="text-muted text-truncate d-block">{email || '—'}</small>
                    </div>

                    <Link
                      href={kind === 'admin' ? '/admin/profile' : '/profile'}
                      className="dropdown-item d-flex align-items-center gap-2 py-2"
                      onClick={() => setMenuOpen(false)}
                    >
                      <i className="ti ti-user-circle fs-16" />
                      <span>{kind === 'admin' ? 'Staff profile' : 'Profile'}</span>
                    </Link>

                    <Link
                      href="/admin"
                      className="dropdown-item d-flex align-items-center gap-2 py-2"
                      onClick={() => setMenuOpen(false)}
                    >
                      <i className="ti ti-dashboard fs-16" />
                      <span>Overview</span>
                    </Link>

                    <Link
                      href="/admin/approvals"
                      className="dropdown-item d-flex align-items-center gap-2 py-2"
                      onClick={() => setMenuOpen(false)}
                    >
                      <i className="ti ti-checklist fs-16" />
                      <span>Approvals</span>
                    </Link>

                    <Link
                      href="/admin/audit-logs"
                      className="dropdown-item d-flex align-items-center gap-2 py-2"
                      onClick={() => setMenuOpen(false)}
                    >
                      <i className="ti ti-file-certificate fs-16" />
                      <span>Audit log</span>
                    </Link>

                    <div className="dropdown-divider my-1" />

                    <a
                      href="#logout"
                      className="dropdown-item d-flex align-items-center gap-2 py-2 text-danger"
                      onClick={(e) => {
                        e.preventDefault();
                        logout();
                      }}
                    >
                      <i className="ti ti-logout fs-16" />
                      <span>Sign out</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>
        </div>

        {/* Main Content Area */}
        <div className="content-page">
          <div className="container-fluid py-3">{children}</div>
        </div>
      </div>

      {/* Global Command Bar Modal (⌘K) */}
      {commandBarOpen && <CommandBarModal isOpen onClose={() => setCommandBarOpen(false)} />}
    </div>
  );
}

export function AppShell({ kind, children }: { kind: 'customer' | 'admin'; children: ReactNode }) {
  return (
    <UserProvider kind={kind}>
      <ShellInner kind={kind}>{children}</ShellInner>
    </UserProvider>
  );
}
