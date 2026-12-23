import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  LayoutDashboard,
  FilePlus2,
  PackageCheck,
  Sparkles,
  FolderKanban,
  ClipboardCheck,
  Bell,
  User,
  ArrowRight,
  X,
} from 'lucide-react';
import { apiRequest } from '../api';

const QUICK_LINKS = [
  { label: 'Overview Dashboard', sub: 'Discover', to: '/student/dashboard', icon: LayoutDashboard },
  { label: 'Explore Items Marketplace', sub: 'Discover', to: '/student/browse-items', icon: Search },
  { label: 'Smart Match Studio', sub: 'Discover', to: '/student/matches', icon: Sparkles },
  { label: 'Report Lost Item (4-Step Wizard)', sub: 'Manage', to: '/student/report-lost', icon: FilePlus2 },
  { label: 'Report Found Item (4-Step Wizard)', sub: 'Manage', to: '/student/report-found', icon: PackageCheck },
  { label: 'My Reports', sub: 'Manage', to: '/student/my-reports', icon: FolderKanban },
  { label: 'My Claims & Collection OTP', sub: 'Recovery', to: '/student/my-claims', icon: ClipboardCheck },
  { label: 'Notifications', sub: 'Account', to: '/student/notifications', icon: Bell },
  { label: 'Profile & Settings', sub: 'Account', to: '/student/profile', icon: User },
];

export default function CommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [liveItems, setLiveItems] = useState([]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setLiveItems([]);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setLiveItems([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest(`/api/browse?q=${encodeURIComponent(query.trim())}&limit=5`)
        .then((res) => setLiveItems(res.items || []))
        .catch(() => setLiveItems([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [open, query]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filteredLinks = QUICK_LINKS.filter(
    (l) => !q || `${l.label} ${l.sub}`.toLowerCase().includes(q)
  );

  const go = (to) => {
    navigate(to);
    onClose();
  };

  return (
    <div className="cmd-backdrop" role="dialog" aria-modal="true" aria-label="Quick navigation and search" onClick={onClose}>
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-input-row">
          <Search size={18} color="var(--text-muted)" />
          <input
            ref={inputRef}
            className="cmd-input"
            placeholder="Jump to a page or search campus items..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
            }}
          />
          <button type="button" className="toast-close" onClick={onClose} aria-label="Close search">
            <X size={18} />
          </button>
        </div>

        <div className="cmd-list">
          {filteredLinks.map(({ label, sub, to, icon: Icon }) => (
            <button key={to} type="button" className="cmd-item" onClick={() => go(to)}>
              <Icon size={16} color="var(--text-muted)" />
              <span>{label}</span>
              <span className="cmd-item-sub">{sub}</span>
            </button>
          ))}

          {liveItems.length > 0 && (
            <>
              <div className="hub-nav-group-label" style={{ marginTop: 8 }}>Matching Campus Reports</div>
              {liveItems.map((it) => (
                <button
                  key={`${it.kind}-${it.id}`}
                  type="button"
                  className="cmd-item"
                  onClick={() => go(`/student/browse-items`)}
                >
                  <span className={`badge ${it.kind === 'found' ? 'badge-found' : 'badge-lost'}`}>{it.kind}</span>
                  <span>{it.itemName}</span>
                  <span className="cmd-item-sub">{it.reportId} <ArrowRight size={12} style={{ verticalAlign: 'middle' }} /></span>
                </button>
              ))}
            </>
          )}

          {filteredLinks.length === 0 && liveItems.length === 0 && (
            <div className="empty-state" style={{ padding: 24 }}>No commands or items match &ldquo;{query}&rdquo;.</div>
          )}
        </div>
      </div>
    </div>
  );
}
