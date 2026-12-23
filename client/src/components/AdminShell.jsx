import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  FileSearch,
  PackageCheck,
  Sparkles,
  ClipboardCheck,
  KeyRound,
  BarChart3,
  History,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import RelayLogo from './RelayLogo';

const ADMIN_GROUPS = [
  {
    label: 'Operations',
    items: [
      { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
      { to: '/admin/claims', label: 'Claim Verification', icon: ClipboardCheck },
      { to: '/admin/handover', label: 'OTP Handover', icon: KeyRound },
    ],
  },
  {
    label: 'Records',
    items: [
      { to: '/admin/lost-items', label: 'Lost Reports', icon: FileSearch },
      { to: '/admin/found-items', label: 'Found Reports', icon: PackageCheck },
      { to: '/admin/matches', label: 'Matching Engine', icon: Sparkles },
      { to: '/admin/users', label: 'User Management', icon: Users },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/admin/notifications', label: 'Notifications', icon: Bell },
      { to: '/admin/activity', label: 'Activity History', icon: History },
      { to: '/admin/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export default function AdminShell({ user, onLogout, title, subtitle, actions, children }) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="hub-shell admin-ops-shell">
      {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} />}

      <aside className={`hub-sidebar ${collapsed ? 'is-collapsed' : ''} ${open ? 'is-open' : ''}`}>
        <div className="hub-sidebar-head">
          <NavLink to="/admin/dashboard" style={{ textDecoration: 'none' }} className="hide-on-collapse">
            <RelayLogo size={32} inverse adminTone />
          </NavLink>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => (open ? setOpen(false) : setCollapsed((c) => !c))}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {open ? <X size={16} /> : collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="hub-nav-scroll" aria-label="Admin navigation">
          {ADMIN_GROUPS.map((g) => (
            <div key={g.label}>
              <div className="hub-nav-group-label hide-on-collapse">{g.label}</div>
              {g.items.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) => `hub-nav-link ${isActive ? 'active' : ''}`}
                  onClick={() => setOpen(false)}
                >
                  <Icon size={18} />
                  <span className="hide-on-collapse">{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="hub-sidebar-foot">
          <div className="hide-on-collapse" style={{ padding: '0 6px 4px', fontSize: 12, color: 'var(--text-muted)' }}>
            Signed in as <strong style={{ color: 'var(--text)' }}>{user.fullName}</strong>
          </div>
          <button type="button" className="btn btn-danger btn-sm btn-block" onClick={onLogout}>
            <LogOut size={16} />
            <span className="hide-on-collapse">Logout</span>
          </button>
        </div>
      </aside>

      <div className="hub-main">
        <header className="hub-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <button type="button" className="icon-btn mobile-menu-btn" onClick={() => setOpen(true)} aria-label="Open menu">
              <Menu size={19} />
            </button>
            <div className="hub-crumbs">
              <span className="hide-on-collapse">Admin Ops</span>
              <span className="hide-on-collapse">/</span>
              <strong>{title}</strong>
            </div>
          </div>
          <div className="topbar-right">{actions}</div>
        </header>

        <main className="hub-body">
          {subtitle && (
            <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 18, marginTop: -8 }}>
              {subtitle}
            </p>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
