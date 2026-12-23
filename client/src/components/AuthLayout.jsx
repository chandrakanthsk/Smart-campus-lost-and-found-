import React from 'react';
import { Link } from 'react-router-dom';
import { Sun, Moon, Landmark } from 'lucide-react';
import RelayLogo from './RelayLogo';

export default function AuthLayout({ variant = 'student', theme, onToggleTheme, wide = false, children }) {
  if (variant === 'admin') {
    return (
      <div className="split-auth-shell admin-split admin-ops-shell">
        <header className="split-pane-top" style={{ padding: '22px 32px' }}>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <RelayLogo size={36} inverse adminTone />
          </Link>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>
            Operations Centre · Authorized Access
          </span>
        </header>

        <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px 20px' }}>
          {children}
        </main>

        <footer style={{ padding: '16px 20px', textAlign: 'center', fontSize: 12.5, color: 'rgba(244,245,243,0.52)' }}>
          <Landmark size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Bannari Amman Institute of Technology · CampFound CD01
        </footer>
      </div>
    );
  }

  return (
    <div className="split-auth-shell">
      {/* LEFT: Deep Forest Green Editorial Hero */}
      <aside className="split-visual" aria-label="CampFound campus recovery hub">
        <div className="split-visual-top">
          <Link to="/" style={{ textDecoration: 'none' }}>
            <RelayLogo size={38} inverse />
          </Link>
        </div>

        <div className="split-visual-body">

          <h2 className="split-hero-headline">
            Find what <span>matters.</span>
          </h2>
          <p className="split-hero-copy">
            Report lost items, browse campus finds, and get matched with your belongings.
          </p>
        </div>

        <img className="campus-scene" src="/images/campus.svg" alt="" />
        <div className="split-visual-foot">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Landmark size={14} /> Bannari Amman Institute of Technology
          </span>

        </div>
      </aside>

      {/* RIGHT: Clean Focused Form Pane */}
      <section className="split-form-pane">
        <div className="split-pane-top">
          <div className="split-mobile-brand">
            <Link to="/" style={{ textDecoration: 'none' }}>
              <RelayLogo size={32} inverse={theme === 'dark'} />
            </Link>
          </div>
          <div style={{ marginLeft: 'auto' }}>
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>

        <div className={`split-form-center ${wide ? 'wide' : ''}`}>{children}</div>

        <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          Bannari Amman Institute of Technology
        </div>
      </section>
    </div>
  );
}
