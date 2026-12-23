import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import UserShell from '../../components/UserShell';
import { apiRequest } from '../../api';
import { formatDateTime } from '../../utils/format';

export default function NotificationsPage({ user, theme, onToggleTheme, onLogout, addToast }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/notifications');
      setItems(res.notifications || []);
      setUnread(res.unreadCount || 0);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (n) => {
    try {
      await apiRequest(`/api/notifications/${n.id}/read`, { method: 'PATCH' });
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: 1 } : x)));
      setUnread((prev) => Math.max(0, prev - (n.is_read ? 0 : 1)));
    } catch {
      // ignore
    }
  };

  const markAll = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'PATCH' });
      setItems((prev) => prev.map((x) => ({ ...x, is_read: 1 })));
      setUnread(0);
      addToast('All notifications marked as read.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <UserShell
      user={user}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onLogout={onLogout}
      title="Notifications"
      subtitle={`${unread} unread notification(s)`}
      actions={
        unread > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={markAll}>
            <CheckCheck size={14} /> Mark all read
          </button>
        )
      }
    >
      <div className="surface-card">
        {loading ? (
          <div className="empty-state">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <Bell size={28} style={{ opacity: 0.35, marginBottom: 8 }} />
            <div>No notifications yet.</div>
          </div>
        ) : (
          <div className="mini-list">
            {items.map((n) => (
              <div
                key={n.id}
                className={`notif-row ${!n.is_read ? 'is-unread' : ''}`}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {!n.is_read && <span className="unread-dot" />}
                    <strong>{n.title}</strong>
                    <span className="mini-time">{formatDateTime(n.created_at)}</span>
                  </div>
                  <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4 }}>{n.message}</p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  {!n.is_read && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => markRead(n)}>Mark read</button>
                  )}
                  {n.link_url && (
                    <button
                      type="button"
                      className="btn btn-lime btn-sm"
                      onClick={async () => {
                        if (!n.is_read) await markRead(n);
                        navigate(n.link_url);
                      }}
                    >
                      Open <ExternalLink size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </UserShell>
  );
}
