import React, { useState, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  Search,
  RefreshCw,
  Check,
  X,
  Trash2,
  Eye,
  KeyRound,
  AlertTriangle,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import AdminShell from '../../components/AdminShell';
import PasswordField from '../../components/PasswordField';
import { apiRequest } from '../../api';
import { statusBadgeClass, formatDateTime } from '../../utils/format';

const CHART_COLORS = ['#BDB4FE', '#16875D', '#D97706', '#DC4261', '#C9F56A', '#8FA095'];

// Reusable confirmation modal for destructive admin moderation actions
function ConfirmModerationModal({ target, onClose, onConfirm }) {
  const [reason, setReason] = useState('Inappropriate or duplicate entry');
  const [mode, setMode] = useState('archive');
  if (!target) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} color="#F59E0B" /> Moderate {target.report_id}
          </h3>
          <button type="button" className="toast-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="form-stack">
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Action for <strong>{target.item_name}</strong>:
          </p>
          <select className="input-control no-left-icon" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="archive">Archive report (soft remove, preserves history)</option>
            <option value="delete">Remove permanently from database</option>
          </select>
          <div className="field">
            <label>Moderation Reason</label>
            <input className="input-control no-left-icon" value={reason} onChange={(e) => setReason(e.target.value)} required />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => onConfirm(target, mode, reason)}>
              Confirm {mode === 'delete' ? 'Removal' : 'Archive'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==================== 1. ADMIN OVERVIEW ====================
export function AdminOverviewPage({ user, onLogout, addToast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiRequest('/api/admin/overview'));
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => { load(); }, [load]);

  const s = data?.stats || {};
  const cards = [
    { label: 'Total Registered Users', val: s.totalUsers, color: '#BDB4FE' },
    { label: 'Total Lost Reports', val: s.totalLostReports, color: '#F87171' },
    { label: 'Total Found Reports', val: s.totalFoundReports, color: '#C9F56A' },
    { label: 'Potential Matches', val: s.potentialMatches, color: '#BDB4FE' },
    { label: 'Pending Claims', val: s.pendingClaims, color: '#FBBF24' },
    { label: 'Approved Claims', val: s.approvedClaims, color: '#4ADE80' },
    { label: 'Rejected Claims', val: s.rejectedClaims, color: '#FB7185' },
    { label: 'Recovered Items', val: s.recoveredItems, color: '#4ADE80' },
    { label: 'Unclaimed Items', val: s.unclaimedItems, color: '#C7CBC8' },
    { label: 'Recovery Success Rate', val: s.recoveryRate !== undefined ? `${s.recoveryRate}%` : '—', color: '#BDB4FE' },
  ];

  return (
    <AdminShell
      user={user}
      onLogout={onLogout}
      title="Administrator Dashboard"
      subtitle="Live database metrics across users, reports, matches, claims, and verified handovers."
      actions={<button type="button" className="btn btn-ghost btn-sm" onClick={load}><RefreshCw size={14} /> Refresh</button>}
    >
      <div className="kpi-grid-5">
        {cards.map((c) => (
          <div key={c.label} className="stat-card">
            <div className="stat-label">{c.label}</div>
            <div className="stat-value" style={{ color: c.color }}>{loading ? '—' : c.val ?? 0}</div>
          </div>
        ))}
      </div>

      <div className="table-card" style={{ marginTop: 22 }}>
        <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700 }}>
          Recent Security &amp; Portal Activity
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Event</th>
              <th>Actor</th>
              <th>Details</th>
              <th>Time (UTC)</th>
            </tr>
          </thead>
          <tbody>
            {(data?.recentLogs || []).length === 0 ? (
              <tr><td colSpan={4} className="empty-state">No recent activity logged.</td></tr>
            ) : (
              data.recentLogs.map((l) => (
                <tr key={l.id}>
                  <td><span className="badge badge-open">{l.action}</span></td>
                  <td>{l.actor_name ? `${l.actor_name} (${l.actor_role})` : 'System'}</td>
                  <td>{l.details}</td>
                  <td style={{ color: 'var(--text-secondary)', fontSize: 12 }}>{formatDateTime(l.created_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}

// ==================== 2. USER MANAGEMENT ====================
export function AdminUsersPage({ user, onLogout, addToast }) {
  const [users, setUsers] = useState([]);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest(`/api/admin/users?role=${encodeURIComponent(role)}&q=${encodeURIComponent(q)}`);
      setUsers(res.users || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  }, [role, q, addToast]);

  useEffect(() => {
    const t = setTimeout(load, 160);
    return () => clearTimeout(t);
  }, [load]);

  const toggleStatus = async (u) => {
    try {
      const res = await apiRequest(`/api/admin/users/${u.id}/status`, { method: 'PATCH', body: { isActive: !u.isActive } });
      addToast(res.message, 'success');
      load();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <AdminShell user={user} onLogout={onLogout} title="User Management" subtitle="Search, inspect, and manage registered students and faculty.">
      <div className="surface-card" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div className="input-wrap" style={{ flex: 1, minWidth: 220 }}>
          <span className="input-icon"><Search size={16} /></span>
          <input className="input-control" placeholder="Search name, email, ID, department..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input-control no-left-icon" style={{ width: 170 }} value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="all">All Roles</option>
          <option value="student">Students</option>
          <option value="faculty">Faculty</option>
          <option value="admin">Admins</option>
        </select>
      </div>

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>ID</th>
              <th>Email</th>
              <th>Activity</th>
              <th>Last Login</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><strong>{u.fullName}</strong></td>
                <td><span className={`dash-role-pill ${u.role}`}>{u.role}</span></td>
                <td>{u.identifier}</td>
                <td>{u.email}</td>
                <td style={{ fontSize: 12 }}>{u.lostCount}L / {u.foundCount}F / {u.claimCount}C</td>
                <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{formatDateTime(u.lastLogin)}</td>
                <td><span className={`badge ${u.isActive ? 'badge-recovered' : 'badge-lost'}`}>{u.isActive ? 'Active' : 'Disabled'}</span></td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(u)}><Eye size={13} /></button>
                    {u.id !== user.id && (
                      <button type="button" className={`btn btn-sm ${u.isActive ? 'btn-danger' : 'btn-lavender'}`} onClick={() => toggleStatus(u)}>
                        {u.isActive ? 'Disable' : 'Activate'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{selected.fullName}</h3>
              <button type="button" className="toast-close" onClick={() => setSelected(null)}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gap: 8, fontSize: 13.5 }}>
              <div><strong>Role:</strong> {selected.role}</div>
              <div><strong>ID:</strong> {selected.identifier}</div>
              <div><strong>Email:</strong> {selected.email}</div>
              <div><strong>Phone:</strong> {selected.mobile || '—'}</div>
              <div><strong>Department:</strong> {selected.department || '—'}</div>
              <div><strong>Year / Section:</strong> {selected.yearOfStudy ? `${selected.yearOfStudy} (${selected.section || 'A'})` : selected.designation || '—'}</div>
              <div><strong>Joined:</strong> {formatDateTime(selected.createdAt)}</div>
              <div><strong>Last Login:</strong> {formatDateTime(selected.lastLogin)}</div>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

// ==================== 3 & 4. LOST / FOUND REPORT MANAGEMENT ====================
export function AdminReportsPage({ kind, user, onLogout, addToast }) {
  const isFound = kind === 'found';
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const [modTarget, setModTarget] = useState(null);

  const endpoint = isFound ? '/api/admin/found-items' : '/api/admin/lost-items';
  const statusOptions = isFound
    ? ['Available', 'Potential Match Found', 'Claim Pending', 'Ownership Verified', 'Ready for Collection', 'Returned']
    : ['Reported', 'Potential Match Found', 'Claim Under Review', 'Recovered', 'Closed'];

  const load = useCallback(async () => {
    try {
      const res = await apiRequest(`${endpoint}?q=${encodeURIComponent(q)}`);
      setItems(res.items || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  }, [endpoint, q, addToast]);

  useEffect(() => {
    const t = setTimeout(load, 160);
    return () => clearTimeout(t);
  }, [load]);

  const updateStatus = async (id, status) => {
    try {
      const res = await apiRequest(`${endpoint}/${id}/status`, { method: 'PATCH', body: { status } });
      addToast(res.message, 'success');
      load();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const confirmMod = async (target, mode, reason) => {
    try {
      const res = await apiRequest(`${endpoint}/${target.id}?mode=${mode}`, { method: 'DELETE', body: { reason } });
      addToast(res.message, 'success');
      setModTarget(null);
      load();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <AdminShell
      user={user}
      onLogout={onLogout}
      title={isFound ? 'Found Report Management' : 'Lost Report Management'}
      subtitle={isFound ? 'Verify found items, manage custody locations, and moderate entries.' : 'Monitor, update statuses, and archive or remove inappropriate lost reports.'}
    >
      <div className="surface-card" style={{ marginBottom: 16 }}>
        <div className="input-wrap">
          <span className="input-icon"><Search size={16} /></span>
          <input className="input-control" placeholder="Search report ID, item, category, or location..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Report ID</th>
              <th>Item</th>
              <th>Category</th>
              <th>Location</th>
              <th>Reporter</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={7} className="empty-state">No reports found.</td></tr>
            ) : (
              items.map((it) => (
                <tr key={it.id}>
                  <td><span className="code-pill">{it.report_id}</span></td>
                  <td><strong>{it.item_name}</strong></td>
                  <td>{it.category}</td>
                  <td>{it.custom_location || it.location}</td>
                  <td>{it.reporter_name || it.reporter_label || 'Campus Desk'}</td>
                  <td>
                    <select className="input-control no-left-icon" style={{ height: 34, width: 175, fontSize: 12.5 }} value={it.status} onChange={(e) => updateStatus(it.id, e.target.value)}>
                      {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </td>
                  <td>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => setModTarget(it)}>
                      <Trash2 size={13} /> Moderate
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmModerationModal target={modTarget} onClose={() => setModTarget(null)} onConfirm={confirmMod} />
    </AdminShell>
  );
}

// ==================== 5. MATCHING MANAGEMENT ====================
export function AdminMatchesPage({ user, onLogout, addToast }) {
  const [matches, setMatches] = useState([]);
  const [tier, setTier] = useState('all');

  useEffect(() => {
    const qs = tier === 'all' ? '' : `&tier=${encodeURIComponent(tier)}`;
    apiRequest(`/api/matches?minScore=30${qs}`)
      .then((res) => setMatches(res.matches || []))
      .catch((err) => addToast(err.message, 'error'));
  }, [tier, addToast]);

  return (
    <AdminShell user={user} onLogout={onLogout} title="Matching Management" subtitle="All rule-based weighted matches generated automatically across campus reports.">
      <div className="dash-tabs">
        {['all', 'Strong Match', 'Possible Match', 'Low Match'].map((t) => (
          <button key={t} type="button" className={`dash-tab ${tier === t ? 'active' : ''}`} onClick={() => setTier(t)}>
            {t === 'all' ? 'All Matches' : t}
          </button>
        ))}
      </div>

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Score</th>
              <th>Tier</th>
              <th>Lost Report</th>
              <th>Found Report</th>
              <th>Explanation</th>
            </tr>
          </thead>
          <tbody>
            {matches.length === 0 ? (
              <tr><td colSpan={5} className="empty-state">No matches found for this filter.</td></tr>
            ) : (
              matches.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.score}%</strong></td>
                  <td><span className={`badge ${statusBadgeClass(m.tier)}`}>{m.tier}</span></td>
                  <td>{m.lostItem.reportId}<br /><strong>{m.lostItem.itemName}</strong></td>
                  <td>{m.foundItem.reportId}<br /><strong>{m.foundItem.itemName}</strong></td>
                  <td style={{ maxWidth: 320, fontSize: 12.5, color: 'var(--text-secondary)' }}>{m.explanation}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}

// ==================== 6. CLAIM VERIFICATION ====================
export function AdminClaimsPage({ user, onLogout, addToast }) {
  const [claims, setClaims] = useState([]);
  const [reviewing, setReviewing] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest('/api/admin/claims');
      setClaims(res.claims || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  }, [addToast]);

  useEffect(() => { load(); }, [load]);

  const act = async (action) => {
    if (!reviewing) return;
    setBusy(true);
    try {
      const res = await apiRequest(`/api/admin/claims/${reviewing.id}`, {
        method: 'PATCH',
        body: { action, remarks },
      });
      addToast(res.message, 'success');
      setReviewing(null);
      setRemarks('');
      load();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell user={user} onLogout={onLogout} title="Claim Verification" subtitle="Inspect confidential evidence side-by-side and approve, reject, or request more proof.">
      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Claim</th>
              <th>Claimant</th>
              <th>Found Item</th>
              <th>Match</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {claims.length === 0 ? (
              <tr><td colSpan={6} className="empty-state">No ownership claims submitted yet.</td></tr>
            ) : (
              claims.map((c) => (
                <tr key={c.id}>
                  <td><span className="code-pill">{c.claim_code}</span></td>
                  <td><strong>{c.claimant_name}</strong><br /><span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{c.claimant_identifier} · {c.claimant_total_claims} claim(s)</span></td>
                  <td><strong>{c.found_name}</strong><br /><span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{c.found_report_id}</span></td>
                  <td>{c.match_score !== null && c.match_score !== undefined ? `${c.match_score}%` : '—'}</td>
                  <td><span className={`badge ${statusBadgeClass(c.status)}`}>{c.status}</span></td>
                  <td>
                    <button type="button" className="btn btn-lavender btn-sm" onClick={() => { setReviewing(c); setRemarks(c.admin_remarks || ''); }}>
                      <Eye size={13} /> Review
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {reviewing && (
        <div className="modal-backdrop" onClick={() => setReviewing(null)}>
          <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 740 }}>
            <div className="modal-head">
              <div>
                <h3>Review Claim {reviewing.claim_code}</h3>
                <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Status: {reviewing.status} · Claimant: {reviewing.claimant_name} ({reviewing.claimant_email})
                </p>
              </div>
              <button type="button" className="toast-close" onClick={() => setReviewing(null)}><X size={20} /></button>
            </div>

            <div className="review-compare-grid">
              <div className="review-box">
                <h4>Found Item (Confidential)</h4>
                <p><strong>{reviewing.found_name}</strong> ({reviewing.found_report_id})</p>
                <p><strong>Question Asked:</strong> {reviewing.found_question || 'None'}</p>
                <p className="secret-highlight"><strong>Hidden Answer / Marks:</strong> {reviewing.found_private_details || 'Not provided'}</p>
                {reviewing.found_image && <img src={reviewing.found_image} alt="Found" className="review-img" />}
              </div>
              <div className="review-box">
                <h4>Claimant Evidence</h4>
                <p><strong>Explanation:</strong> {reviewing.explanation}</p>
                <p><strong>Unique Marks:</strong> {reviewing.identifying_marks || '—'}</p>
                <p><strong>Answer Given:</strong> {reviewing.verification_answers || '—'}</p>
                {reviewing.extra_evidence_note && <p><strong>Additional Proof:</strong> {reviewing.extra_evidence_note}</p>}
                {reviewing.evidence_image_url && <img src={reviewing.evidence_image_url} alt="Proof" className="review-img" />}
              </div>
            </div>

            <div className="field" style={{ marginTop: 14 }}>
              <label>Administrator Remarks</label>
              <textarea className="input-control no-left-icon" style={{ minHeight: 70 }} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Add verification remarks or explain what extra evidence is needed..." />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => act('reject')}>
                <X size={14} /> Reject
              </button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act('request_evidence')}>
                Request More Evidence
              </button>
              <button type="button" className="btn btn-lavender btn-sm" disabled={busy} onClick={() => act('approve')}>
                {busy ? <Loader2 size={14} className="spin" /> : <Check size={14} />} Approve &amp; Generate OTP
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

// ==================== 7. SECURE OTP HANDOVER ====================
export function AdminHandoverPage({ user, onLogout, addToast }) {
  const [rows, setRows] = useState([]);
  const [otpInputs, setOtpInputs] = useState({});
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest('/api/admin/handovers');
      setRows(res.handovers || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  }, [addToast]);

  useEffect(() => { load(); }, [load]);

  const verifyOtp = async (claimId) => {
    const otp = String(otpInputs[claimId] || '').trim();
    setBusyId(claimId);
    try {
      const res = await apiRequest(`/api/admin/handovers/${claimId}/verify`, { method: 'POST', body: { otp } });
      addToast(res.message, 'success');
      setOtpInputs((p) => ({ ...p, [claimId]: '' }));
      load();
    } catch (err) {
      addToast(err.message, 'error');
      load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminShell user={user} onLogout={onLogout} title="Secure OTP Handover" subtitle="Verify the claimant's private 6-digit OTP to complete physical item return.">
      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Claim / Item</th>
              <th>Claimant</th>
              <th>Status</th>
              <th>Attempts</th>
              <th>Expiry (UTC)</th>
              <th>Verify / Receipt</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="empty-state">No approved claims awaiting handover yet.</td></tr>
            ) : (
              rows.map((h) => (
                <tr key={h.id}>
                  <td><span className="code-pill">{h.claim_code}</span><br /><strong>{h.found_name}</strong></td>
                  <td>{h.claimant_name}<br /><span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{h.claimant_identifier}</span></td>
                  <td><span className={`badge ${statusBadgeClass(h.status)}`}>{h.status}</span></td>
                  <td>{h.attempts} / {h.max_attempts}</td>
                  <td style={{ fontSize: 12 }}>{formatDateTime(h.expires_at)}</td>
                  <td>
                    {h.status === 'pending' ? (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input
                          className="input-control no-left-icon"
                          style={{ height: 34, width: 112, letterSpacing: '0.18em', fontWeight: 700, textAlign: 'center' }}
                          maxLength={6}
                          placeholder="6-digit"
                          value={otpInputs[h.claim_id] || ''}
                          onChange={(e) => setOtpInputs((p) => ({ ...p, [h.claim_id]: e.target.value.replace(/\D/g, '') }))}
                        />
                        <button type="button" className="btn btn-lavender btn-sm" disabled={busyId === h.claim_id} onClick={() => verifyOtp(h.claim_id)}>
                          <KeyRound size={13} /> Verify
                        </button>
                      </div>
                    ) : h.status === 'verified' ? (
                      <span style={{ fontSize: 12.5, color: '#4ADE80', fontWeight: 700 }}>
                        <ShieldCheck size={13} style={{ verticalAlign: 'middle' }} /> {h.receipt_code}
                      </span>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{h.status}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}

// ==================== 8. ANALYTICS (RECHARTS) ====================
export function AdminAnalyticsPage({ user, onLogout, addToast }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    apiRequest('/api/admin/analytics')
      .then(setData)
      .catch((err) => addToast(err.message, 'error'));
  }, [addToast]);

  return (
    <AdminShell user={user} onLogout={onLogout} title="Campus Analytics" subtitle="Live charts computed directly from SQLite reports, claims, and verified handovers.">
      {!data ? (
        <div className="empty-state">Loading analytics...</div>
      ) : (
        <div className="analytics-grid">
          <div className="surface-card">
            <h3 style={{ marginBottom: 12 }}>Lost vs Found Items</h3>
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={data.lostVsFound} dataKey="value" nameKey="name" outerRadius={80} label>
                  {data.lostVsFound.map((_, i) => <Cell key={i} fill={i === 0 ? '#F87171' : '#10B981'} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="surface-card">
            <h3 style={{ marginBottom: 12 }}>Recovered vs Unclaimed</h3>
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={data.recoveredVsUnclaimed} dataKey="value" nameKey="name" outerRadius={80} label>
                  {data.recoveredVsUnclaimed.map((_, i) => <Cell key={i} fill={i === 0 ? '#34D399' : '#6366F1'} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="surface-card">
            <h3 style={{ marginBottom: 12 }}>Most Lost Categories</h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.byCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="category" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#818CF8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="surface-card">
            <h3 style={{ marginBottom: 12 }}>Top Campus Locations</h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.byLocation}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="location" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#38BDF8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="surface-card">
            <h3 style={{ marginBottom: 12 }}>Claim Verification Statistics</h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.claimStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="name" stroke="#94A3B8" />
                <YAxis stroke="#94A3B8" allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {data.claimStats.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
            <div className="stat-label" style={{ fontSize: 14 }}>Average Verified Recovery Time</div>
            <div className="stat-value" style={{ fontSize: 44, color: '#34D399' }}>
              {data.avgRecoveryHours > 0 ? `${data.avgRecoveryHours} hrs` : 'No handovers yet'}
            </div>
            <p style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
              Calculated from found report timestamp to successful OTP physical handover.
            </p>
          </div>

          <div className="surface-card" style={{ gridColumn: '1 / -1' }}>
            <h3 style={{ marginBottom: 12 }}>Monthly Reports Trend</h3>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={data.monthlyReports}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="month" stroke="#94A3B8" />
                <YAxis stroke="#94A3B8" allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="lost" name="Lost" fill="#F87171" radius={[6, 6, 0, 0]} />
                <Bar dataKey="found" name="Found" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

// ==================== 9. ACTIVITY & STATUS HISTORY ====================
export function AdminActivityPage({ user, onLogout, addToast }) {
  const [tab, setTab] = useState('audit');
  const [data, setData] = useState({ logs: [], history: [] });

  useEffect(() => {
    apiRequest('/api/admin/activity')
      .then(setData)
      .catch((err) => addToast(err.message, 'error'));
  }, [addToast]);

  return (
    <AdminShell user={user} onLogout={onLogout} title="Activity & Audit History" subtitle="Complete trail of administrator actions, moderation reasons, and status changes.">
      <div className="dash-tabs">
        <button type="button" className={`dash-tab ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')}>Audit Logs ({data.logs.length})</button>
        <button type="button" className={`dash-tab ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}>Status History ({data.history.length})</button>
      </div>

      <div className="table-card">
        {tab === 'audit' ? (
          <table className="data-table">
            <thead><tr><th>Action</th><th>Actor</th><th>Details</th><th>Time (UTC)</th></tr></thead>
            <tbody>
              {data.logs.map((l) => (
                <tr key={l.id}>
                  <td><span className="badge badge-open">{l.action}</span></td>
                  <td>{l.actor_name ? `${l.actor_name} (${l.actor_role})` : 'System'}</td>
                  <td>{l.details}</td>
                  <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{formatDateTime(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="data-table">
            <thead><tr><th>Entity</th><th>Transition</th><th>Reason</th><th>Changed By</th><th>Time (UTC)</th></tr></thead>
            <tbody>
              {data.history.map((h) => (
                <tr key={h.id}>
                  <td>{h.entity_type} #{h.entity_id}</td>
                  <td>{h.old_status || '—'} → <strong>{h.new_status}</strong></td>
                  <td>{h.reason || '—'}</td>
                  <td>{h.changed_by_name || 'System'}</td>
                  <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{formatDateTime(h.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AdminShell>
  );
}

// ==================== 10. ADMIN NOTIFICATIONS ====================
export function AdminNotificationsPage({ user, onLogout, addToast }) {
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest('/api/notifications');
      setItems(res.notifications || []);
      setUnread(res.unreadCount || 0);
    } catch (err) {
      addToast(err.message, 'error');
    }
  }, [addToast]);

  useEffect(() => { load(); }, [load]);

  const markAll = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'PATCH' });
      load();
      addToast('All notifications marked as read.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <AdminShell
      user={user}
      onLogout={onLogout}
      title="Notifications"
      subtitle={`${unread} unread administrative alert(s)`}
      actions={unread > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={markAll}>Mark all read</button>}
    >
      <div className="surface-card">
        {items.length === 0 ? (
          <div className="empty-state">No administrative notifications yet.</div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {items.map((n) => (
              <div key={n.id} className={`notif-row ${!n.is_read ? 'is-unread' : ''}`}>
                <div>
                  <strong>{n.title}</strong>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3 }}>{n.message}</div>
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{formatDateTime(n.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </AdminShell>
  );
}

// ==================== 11. ADMIN SETTINGS & CHANGE PASSWORD ====================
export function AdminSettingsPage({ user, onLogout, addToast }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Please fill in all password fields.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest('/api/admin/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword, confirmPassword },
      });
      setSuccess(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      addToast(res.message, 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      user={user}
      onLogout={onLogout}
      title="Admin Settings"
      subtitle="Manage your administrator account details and security credentials."
    >
      <div style={{ display: 'grid', gap: 18, maxWidth: 640 }}>
        <div className="surface-card" style={{ display: 'grid', gap: 6, fontSize: 14 }}>
          <h3 style={{ marginBottom: 4 }}>Administrator Identity</h3>
          <div><strong>Name:</strong> {user.fullName}</div>
          <div><strong>Username:</strong> {String(user.identifier || '').toLowerCase()}</div>
          <div><strong>Email:</strong> {user.email}</div>
          <div><strong>Role:</strong> {user.role}</div>
          <div><strong>Status:</strong> Active · {user.verificationStatus || 'Verified'}</div>
        </div>

        <div className="surface-card">
          <h3 style={{ marginBottom: 6 }}>Change Password</h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
            Enter your current password to set a new strong password (min 8 characters with uppercase, lowercase, number, and symbol).
          </p>

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            {error && <div className="inline-alert error" role="alert">{error}</div>}
            {success && <div className="inline-alert success" role="status">{success}</div>}

            <PasswordField
              id="adm-cur-pwd"
              label="Current Password"
              value={currentPassword}
              onChange={(e) => { setCurrentPassword(e.target.value); setError(''); }}
              placeholder="Enter current password"
              autoComplete="current-password"
            />
            <PasswordField
              id="adm-new-pwd"
              label="New Password"
              value={newPassword}
              onChange={(e) => { setNewPassword(e.target.value); setError(''); }}
              placeholder="Create a new strong password"
              autoComplete="new-password"
              showStrength
            />
            <PasswordField
              id="adm-cfm-pwd"
              label="Confirm New Password"
              value={confirmPassword}
              onChange={(e) => { setConfirmPassword(e.target.value); setError(''); }}
              placeholder="Re-enter new password"
              autoComplete="new-password"
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-lavender" disabled={saving}>
                {saving ? <><Loader2 size={16} className="spin" /> Updating...</> : 'Update Password'}
              </button>
            </div>
          </form>
        </div>

        <div className="surface-card" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          <strong style={{ color: 'var(--text)' }}>Forgot your administrator password?</strong>
          <p style={{ marginTop: 4 }}>Run this secure local terminal command on the server host:</p>
          <pre style={{ marginTop: 8, padding: '10px 12px', borderRadius: 10, background: 'var(--surface-2)', overflowX: 'auto', fontSize: 12.5 }}>
            npm.cmd --prefix server run reset-admin-password
          </pre>
        </div>
      </div>
    </AdminShell>
  );
}
