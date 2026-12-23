import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Search,
  Sparkles,
  FilePlus2,
  PackageCheck,
  FolderKanban,
  ClipboardCheck,
  Route as RouteIcon,
  Bell,
  User,
  Settings,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
} from 'lucide-react';
import RelayLogo from './RelayLogo';
import CommandPalette from './CommandPalette';
import { apiRequest } from '../api';

const NAV_GROUPS = [
  {
    label: 'Discover',
    items: [
      { to: '/student/dashboard', label: 'Overview', icon: LayoutDashboard },
      { to: '/student/browse-items', label: 'Explore Items', icon: Search },
      { to: '/student/matches', label: 'Smart Matches', icon: Sparkles },
    ],
  },
  {
    label: 'Manage',
    items: [
      { to: '/student/report-lost', label: 'Report Lost', icon: FilePlus2 },
      { to: '/student/report-found', label: 'Report Found', icon: PackageCheck },
      { to: '/student/my-reports', label: 'My Reports', icon: FolderKanban },
    ],
  },
  {
    label: 'Recovery',
    items: [
      { to: '/student/my-claims', label: 'My Claims', icon: ClipboardCheck },
      { to: '/student/my-claims?view=tracker', label: 'Recovery Tracker', icon: RouteIcon },
    ],
  },
  {
    label: 'Account',
    items: [
      { to: '/student/notifications', label: 'Notifications', icon: Bell, badge: true },
      { to: '/student/profile', label: 'Profile', icon: User },
      { to: '/student/profile?tab=settings', label: 'Settings', icon: Settings },
    ],
  },
];

export default function UserShell({ user, theme, onToggleTheme, onLogout, title, subtitle, actions, children }) {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let active = true;
    const fetchUnread = () => {
      apiRequest('/api/notifications')
        .then((res) => { if (active) setUnread(res.unreadCount || 0); })
        .catch(() => {});
    };
    fetchUnread();
    const timer = setInterval(fetchUnread, 25000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  return (
    <div className="hub-shell">
      {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}

      <aside className={`hub-sidebar ${collapsed ? 'is-collapsed' : ''} ${sidebarOpen ? 'is-open' : ''}`}>
        <div className="hub-sidebar-head">
          <NavLink to="/student/dashboard" style={{ textDecoration: 'none' }} className="hide-on-collapse">
            <RelayLogo size={32} inverse={theme === 'dark'} />
          </NavLink>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => (sidebarOpen ? setSidebarOpen(false) : setCollapsed((c) => !c))}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarOpen ? <X size={16} /> : collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="hub-nav-scroll" aria-label="CampFound navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="hub-nav-group-label hide-on-collapse">{group.label}</div>
              {group.items.map(({ to, label, icon: Icon, badge }) => (
                <NavLink
                  key={label}
                  to={to}
                  end={to === '/student/dashboard' || to === '/student/my-claims' || to === '/student/profile'}
                  className={({ isActive }) => `hub-nav-link ${isActive && !to.includes('?') ? 'active' : ''}`}
                  onClick={() => setSidebarOpen(false)}
                  title={collapsed ? label : undefined}
                >
                  <Icon size={18} />
                  <span className="hide-on-collapse">{label}</span>
                  {badge && unread > 0 && (
                    <span className="nav-count-pill hide-on-collapse">{unread > 99 ? '99+' : unread}</span>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="hub-sidebar-foot">
          <button type="button" className="btn btn-danger btn-sm btn-block" onClick={onLogout} title="Logout">
            <LogOut size={16} />
            <span className="hide-on-collapse">Logout</span>
          </button>
        </div>
      </aside>

      <div className="hub-main">
        <header className="hub-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <button type="button" className="icon-btn mobile-menu-btn" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
              <Menu size={19} />
            </button>
            <div className="hub-crumbs">
              <span className="hide-on-collapse">CampFound</span>
              <span className="hide-on-collapse">/</span>
              <strong>{title}</strong>
            </div>
          </div>

          <div className="topbar-right">
            <button type="button" className="cmd-trigger-btn" onClick={() => setCmdOpen(true)} aria-label="Quick search (Ctrl+K)">
              <Search size={15} />
              <span>Search items or pages...</span>
              <span className="cmd-kbd">Ctrl K</span>
            </button>
            {actions}
            <button type="button" className="icon-btn" onClick={() => navigate('/student/notifications')} aria-label="Notifications">
              <Bell size={17} />
              {unread > 0 && <span className="bell-badge">{unread > 9 ? '9+' : unread}</span>}
            </button>
            <button type="button" className="icon-btn" onClick={onToggleTheme} aria-label="Toggle color theme">
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button type="button" style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }} onClick={() => navigate('/student/profile')} aria-label="My profile">
              {user.profileImage ? (
                <img src={user.profileImage} alt={user.fullName} className="avatar-circle" />
              ) : (
                <div className="avatar-fallback">{String(user.fullName || 'U').slice(0, 1).toUpperCase()}</div>
              )}
            </button>
          </div>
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

      {/* Floating Mobile Bottom Dock */}
      <nav className="mobile-dock" aria-label="Mobile quick navigation">
        <NavLink to="/student/dashboard" className={({ isActive }) => `dock-link ${isActive ? 'active' : ''}`}>
          <LayoutDashboard size={19} />
          <span>Home</span>
        </NavLink>
        <NavLink to="/student/browse-items" className={({ isActive }) => `dock-link ${isActive ? 'active' : ''}`}>
          <Search size={19} />
          <span>Explore</span>
        </NavLink>
        <NavLink to="/student/report-lost" className="dock-center-btn" aria-label="Report Lost Item">
          <Plus size={24} strokeWidth={2.5} />
        </NavLink>
        <NavLink to="/student/matches" className={({ isActive }) => `dock-link ${isActive ? 'active' : ''}`}>
          <Sparkles size={19} />
          <span>Matches</span>
        </NavLink>
        <NavLink to="/student/profile" className={({ isActive }) => `dock-link ${isActive ? 'active' : ''}`}>
          <User size={19} />
          <span>Profile</span>
        </NavLink>
      </nav>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
