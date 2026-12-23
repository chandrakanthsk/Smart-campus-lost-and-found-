import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Edit3, Eye, X, Loader2 } from 'lucide-react';
import UserShell from '../../components/UserShell';
import ItemDetailModal from '../../components/ItemDetailModal';
import { apiRequest } from '../../api';
import { statusBadgeClass } from '../../utils/format';

export default function MyReportsPage({ user, theme, onToggleTheme, onLogout, addToast }) {
  const [tab, setTab] = useState('lost');
  const [data, setData] = useState({ lost: [], found: [] });
  const [loading, setLoading] = useState(true);
  const [detailItem, setDetailItem] = useState(null);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/my-reports');
      setData({ lost: res.lost || [], found: res.found || [] });
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const endpoint = editing.kind === 'lost' ? `/api/lost-items/${editing.id}` : `/api/found-items/${editing.id}`;
      const res = await apiRequest(endpoint, {
        method: 'PATCH',
        body: {
          itemName: editing.itemName,
          description: editing.description,
          brand: editing.brand,
          color: editing.color,
          extraInfo: editing.extraInfo,
          privateDetails: editing.privateDetails,
          ...(editing.kind === 'lost' ? { status: editing.status } : {}),
        },
      });
      addToast(res.message, 'success');
      setEditing(null);
      load();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const rows = tab === 'lost' ? data.lost : data.found;

  return (
    <UserShell
      user={user}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onLogout={onLogout}
      title="My Reports"
      subtitle="View, edit, and track the status of all your submitted lost and found reports."
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div className="dash-tabs" style={{ marginBottom: 0 }}>
          <button type="button" className={`dash-tab ${tab === 'lost' ? 'active' : ''}`} onClick={() => setTab('lost')}>
            My Lost Reports ({data.lost.length})
          </button>
          <button type="button" className={`dash-tab ${tab === 'found' ? 'active' : ''}`} onClick={() => setTab('found')}>
            My Found Reports ({data.found.length})
          </button>
        </div>
        <Link to={tab === 'lost' ? '/student/report-lost' : '/student/report-found'} className="btn btn-lime btn-sm">
          + New {tab === 'lost' ? 'Lost' : 'Found'} Report
        </Link>
      </div>

      <div className="table-card">
        {loading ? (
          <div className="empty-state">Loading your reports...</div>
        ) : rows.length === 0 ? (
          <div className="empty-state">You have no {tab} item reports yet.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Report ID</th>
                <th>Item Name</th>
                <th>Category</th>
                <th>Location</th>
                <th>Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><span className="report-code-pill">{r.reportId}</span></td>
                  <td><strong>{r.itemName}</strong></td>
                  <td>{r.category}</td>
                  <td>{r.location}</td>
                  <td>{r.date}</td>
                  <td><span className={`badge ${statusBadgeClass(r.status)}`}>{r.status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDetailItem(r)}><Eye size={13} /> View</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ ...r })}><Edit3 size={13} /> Edit</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <ItemDetailModal item={detailItem} onClose={() => setDetailItem(null)} />

      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Edit {editing.reportId}</h3>
              <button type="button" className="toast-close" onClick={() => setEditing(null)}><X size={18} /></button>
            </div>
            <form className="form-stack" onSubmit={handleSaveEdit}>
              <div className="field">
                <label>Item Name</label>
                <input className="input-control no-left-icon" value={editing.itemName} onChange={(e) => setEditing({ ...editing, itemName: e.target.value })} required />
              </div>
              <div className="field">
                <label>Description</label>
                <textarea className="input-control no-left-icon" value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} required />
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label>Brand</label>
                  <input className="input-control no-left-icon" value={editing.brand || ''} onChange={(e) => setEditing({ ...editing, brand: e.target.value })} />
                </div>
                <div className="field">
                  <label>Colour</label>
                  <input className="input-control no-left-icon" value={editing.color || ''} onChange={(e) => setEditing({ ...editing, color: e.target.value })} />
                </div>
              </div>
              <div className="field">
                <label>Confidential / Private Details</label>
                <textarea className="input-control no-left-icon" style={{ minHeight: 68 }} value={editing.privateDetails || ''} onChange={(e) => setEditing({ ...editing, privateDetails: e.target.value })} />
              </div>
              {editing.kind === 'lost' && (
                <div className="field">
                  <label>Status</label>
                  <select className="input-control no-left-icon" value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
                    <option value="Reported">Reported</option>
                    <option value="Potential Match Found">Potential Match Found</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" className="btn btn-lime btn-sm" disabled={saving}>
                  {saving ? <><Loader2 size={14} className="spin" /> Saving...</> : 'Save & Recalculate Matches'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </UserShell>
  );
}
