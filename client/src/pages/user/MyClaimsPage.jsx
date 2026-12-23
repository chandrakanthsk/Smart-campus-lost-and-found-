import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { KeyRound, Upload, X, CheckCircle2, Loader2, Check } from 'lucide-react';
import UserShell from '../../components/UserShell';
import ImageUploadField from '../../components/ImageUploadField';
import { apiRequest } from '../../api';
import { statusBadgeClass, formatDateTime } from '../../utils/format';

const STAGES = ['Reported', 'Matched', 'Claim Submitted', 'Verified', 'Ready for Collection', 'Returned'];

function stageIndex(status = '') {
  const s = status.toLowerCase();
  if (s.includes('returned')) return 5;
  if (s.includes('ready')) return 4;
  if (s.includes('approved')) return 3;
  return 2;
}

export default function MyClaimsPage({ user, theme, onToggleTheme, onLogout, addToast }) {
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [evidenceClaim, setEvidenceClaim] = useState(null);
  const [extraNote, setExtraNote] = useState('');
  const [extraImg, setExtraImg] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/claims/mine');
      setClaims(res.claims || []);
    } catch (err) {
      addToast(err.message, 'error');
    } finally { setLoading(false); }
  }, [addToast]);

  useEffect(() => { load(); }, [load]);

  const submitEvidence = async (e) => {
    e.preventDefault();
    if (!evidenceClaim) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/api/claims/${evidenceClaim.id}/evidence`, {
        method: 'PATCH',
        body: { extraEvidenceNote: extraNote, evidenceImageDataUrl: extraImg || undefined },
      });
      addToast(res.message, 'success');
      setEvidenceClaim(null); setExtraNote(''); setExtraImg('');
      load();
    } catch (err) {
      addToast(err.message, 'error');
    } finally { setSaving(false); }
  };

  return (
    <UserShell
      user={user}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onLogout={onLogout}
      title="My Claims & Recovery Tracker"
      subtitle="Follow your verification timeline, respond to admin feedback, and access your private collection pass."
    >
      {loading ? (
        <div className="skeleton-card" />
      ) : claims.length === 0 ? (
        <div className="surface-card empty-state">You have not submitted any ownership claims yet.</div>
      ) : (
        <div style={{ display: 'grid', gap: 18 }}>
          {claims.map((c) => {
            const idx = stageIndex(c.status);
            return (
              <motion.article key={c.id} className="surface-card" style={{ display: 'grid', gap: 14 }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="code-pill">{c.claimCode}</span>
                    <strong style={{ fontSize: 17 }}>{c.foundName}</strong>
                    <span className="code-pill">{c.foundReportId}</span>
                  </div>
                  <span className={`badge ${statusBadgeClass(c.status)}`}>{c.status}</span>
                </div>

                {/* Visual Recovery Timeline */}
                {c.status !== 'Rejected' && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {STAGES.map((st, i) => (
                      <span
                        key={st}
                        className={`badge ${i < idx ? 'badge-recovered' : i === idx ? 'badge-open' : 'badge-closed'}`}
                      >
                        {i < idx && <Check size={11} />} {st}
                      </span>
                    ))}
                  </div>
                )}

                <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', display: 'grid', gap: 4 }}>
                  <span><strong>Collection Point:</strong> {c.foundStorage} · {c.foundLocation}</span>
                  <span><strong>Your Explanation:</strong> {c.explanation}</span>
                  {c.adminRemarks && <span><strong>Admin Feedback:</strong> {c.adminRemarks}</span>}
                </div>

                {/* Secure Collection Pass (Private 6-Digit OTP) */}
                {c.collectionOtp && (
                  <div className="otp-pass">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 42, height: 42, borderRadius: 12, background: 'rgba(201,245,106,0.18)', color: 'var(--lime)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <KeyRound size={20} />
                      </div>
                      <div>
                        <strong style={{ fontSize: 14.5, color: '#F3F5EE' }}>Secure Collection Pass</strong>
                        <div style={{ fontSize: 12, color: 'rgba(243,245,238,0.75)' }}>
                          Show this single-use code at the desk · Expires {formatDateTime(c.otpExpiresAt)} UTC
                        </div>
                      </div>
                    </div>
                    <div className="otp-digits">{c.collectionOtp}</div>
                  </div>
                )}

                {c.status === 'Successfully Returned' && c.receiptCode && (
                  <div className="inline-alert success">
                    <CheckCircle2 size={18} />
                    <span>Successfully returned on {formatDateTime(c.handoverVerifiedAt)} · Receipt <strong>{c.receiptCode}</strong></span>
                  </div>
                )}

                {c.status === 'Additional Evidence Required' && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-lime btn-sm" onClick={() => { setEvidenceClaim(c); setExtraNote(''); setExtraImg(''); }}>
                      <Upload size={14} /> Provide Requested Evidence
                    </button>
                  </div>
                )}
              </motion.article>
            );
          })}
        </div>
      )}

      {evidenceClaim && (
        <div className="modal-backdrop" onClick={() => setEvidenceClaim(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Submit Evidence — {evidenceClaim.claimCode}</h3>
              <button type="button" className="icon-btn" onClick={() => setEvidenceClaim(null)}><X size={18} /></button>
            </div>
            <form className="form-stack" onSubmit={submitEvidence}>
              <div className="field">
                <label>Additional Details *</label>
                <textarea className="input-control no-left-icon" value={extraNote} onChange={(e) => setExtraNote(e.target.value)} required />
              </div>
              <ImageUploadField label="Supporting Proof Image (Optional)" value={extraImg} onChange={setExtraImg} addToast={addToast} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEvidenceClaim(null)}>Cancel</button>
                <button type="submit" className="btn btn-lime btn-sm" disabled={saving}>
                  {saving ? <><Loader2 size={14} className="spin" /> Sending...</> : 'Submit Evidence'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </UserShell>
  );
}
