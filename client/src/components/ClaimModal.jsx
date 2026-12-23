import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, Loader2, ArrowLeft, ArrowRight, Check } from 'lucide-react';
import ImageUploadField from './ImageUploadField';
import { apiRequest } from '../api';

const STEPS = ['Explanation', 'Verification', 'Evidence', 'Review'];

export default function ClaimModal({ foundItem, defaultLostId = '', user, onClose, onSubmitted, addToast }) {
  const [step, setStep] = useState(0);
  const [myLost, setMyLost] = useState([]);
  const [lostItemId, setLostItemId] = useState(defaultLostId ? String(defaultLostId) : '');
  const [explanation, setExplanation] = useState('');
  const [identifyingMarks, setIdentifyingMarks] = useState('');
  const [verificationAnswers, setVerificationAnswers] = useState('');
  const [evidenceImageDataUrl, setEvidenceImageDataUrl] = useState('');
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest('/api/my-reports').then((r) => setMyLost(r.lost || [])).catch(() => {});
  }, []);

  if (!foundItem) return null;

  const canNext = () => {
    if (step === 0 && explanation.trim().length < 10) {
      addToast('Please explain why this item is yours (at least 10 characters).', 'warning');
      return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/claims', {
        method: 'POST',
        body: {
          foundItemId: foundItem.id,
          lostItemId: lostItemId ? Number(lostItemId) : null,
          explanation,
          identifyingMarks,
          verificationAnswers,
          evidenceImageDataUrl: evidenceImageDataUrl || undefined,
          comments,
        },
      });
      addToast(res.message, 'success');
      if (onSubmitted) onSubmitted(res);
      onClose();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Claim ownership wizard">
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>Ownership Verification</h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {foundItem.reportId} · {foundItem.itemName}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        {/* 4-Step Progress Bar */}
        <div className="wizard-stepper" style={{ marginBottom: 18 }}>
          {STEPS.map((label, i) => (
            <div key={label} className={`wizard-step-pill ${i === step ? 'active' : i < step ? 'done' : ''}`} style={{ padding: '8px 10px', fontSize: 12 }}>
              <span className="wizard-step-num" style={{ width: 20, height: 20, fontSize: 11 }}>
                {i < step ? <Check size={12} /> : i + 1}
              </span>
              <span>{label}</span>
            </div>
          ))}
        </div>

        <div className="form-stack">
          {step === 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 12, background: 'var(--surface-2)', fontSize: 13 }}>
                <ShieldCheck size={16} color="var(--success)" />
                <span>Claiming as <strong>{user.fullName}</strong> ({user.identifier})</span>
              </div>
              {myLost.length > 0 && (
                <div className="field">
                  <label>Link your lost report (optional)</label>
                  <select className="input-control no-left-icon" value={lostItemId} onChange={(e) => setLostItemId(e.target.value)}>
                    <option value="">None / Not previously reported</option>
                    {myLost.map((l) => <option key={l.id} value={l.id}>{l.reportId} — {l.itemName}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label>Why do you believe this item belongs to you? *</label>
                <textarea className="input-control no-left-icon" placeholder="Share when and where you lost it and how you recognize it." value={explanation} onChange={(e) => setExplanation(e.target.value)} required />
              </div>
            </>
          )}

          {step === 1 && (
            <>
              {foundItem.verificationQuestion && (
                <div className="confidential-box">
                  <strong style={{ fontSize: 13 }}>Verification Question from Finder</strong>
                  <p style={{ fontSize: 13.5, marginTop: 4 }}>{foundItem.verificationQuestion}</p>
                </div>
              )}
              <div className="field">
                <label>Your Answer</label>
                <input className="input-control no-left-icon" placeholder="Describe the hidden clue clearly..." value={verificationAnswers} onChange={(e) => setVerificationAnswers(e.target.value)} />
              </div>
              <div className="field">
                <label>Unique Identifying Marks</label>
                <input className="input-control no-left-icon" placeholder="Serial number, scratches, initials, stickers, contents..." value={identifyingMarks} onChange={(e) => setIdentifyingMarks(e.target.value)} />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <ImageUploadField label="Supporting Proof / Purchase Receipt / Photo (Optional)" value={evidenceImageDataUrl} onChange={setEvidenceImageDataUrl} addToast={addToast} />
              <div className="field">
                <label>Additional Comments for Administrator</label>
                <textarea className="input-control no-left-icon" style={{ minHeight: 74 }} placeholder="Any extra context to speed up verification..." value={comments} onChange={(e) => setComments(e.target.value)} />
              </div>
            </>
          )}

          {step === 3 && (
            <div className="review-summary-grid">
              <div className="review-summary-box">
                <strong style={{ fontSize: 12, color: 'var(--text-muted)' }}>ITEM</strong>
                <span>{foundItem.itemName}</span>
                <span className="code-pill" style={{ width: 'fit-content' }}>{foundItem.reportId}</span>
              </div>
              <div className="review-summary-box">
                <strong style={{ fontSize: 12, color: 'var(--text-muted)' }}>CLAIMANT</strong>
                <span>{user.fullName}</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{user.email}</span>
              </div>
              <div className="review-summary-box" style={{ gridColumn: '1 / -1' }}>
                <strong style={{ fontSize: 12, color: 'var(--text-muted)' }}>EXPLANATION &amp; CLUES</strong>
                <span>{explanation}</span>
                {verificationAnswers && <span style={{ fontSize: 12.5 }}><strong>Answer:</strong> {verificationAnswers}</span>}
                {identifyingMarks && <span style={{ fontSize: 12.5 }}><strong>Marks:</strong> {identifyingMarks}</span>}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (step === 0 ? onClose() : setStep((s) => s - 1))}>
              <ArrowLeft size={15} /> {step === 0 ? 'Cancel' : 'Previous'}
            </button>
            {step < STEPS.length - 1 ? (
              <button type="button" className="btn btn-forest btn-sm" onClick={() => canNext() && setStep((s) => s + 1)}>
                Continue <ArrowRight size={15} />
              </button>
            ) : (
              <button type="button" className="btn btn-lime btn-sm" disabled={submitting} onClick={handleSubmit}>
                {submitting ? <><Loader2 size={15} className="spin" /> Submitting...</> : 'Submit Ownership Claim'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
