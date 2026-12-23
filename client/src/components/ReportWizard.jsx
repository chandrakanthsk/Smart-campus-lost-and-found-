import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Smartphone,
  Calculator,
  Wallet,
  Backpack,
  Key,
  CreditCard,
  BookOpen,
  Headphones,
  Package,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Upload,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import UserShell from './UserShell';
import { apiRequest } from '../api';

const TILE_OPTIONS = [
  { label: 'Mobile Phones', icon: Smartphone },
  { label: 'Calculators', icon: Calculator },
  { label: 'Wallets', icon: Wallet },
  { label: 'Bags', icon: Backpack },
  { label: 'Keys', icon: Key },
  { label: 'ID Cards', icon: CreditCard },
  { label: 'Books', icon: BookOpen },
  { label: 'Electronics', icon: Headphones },
  { label: 'Other Items', icon: Package },
];

const STEPS = ['What item?', 'Where & when?', 'Photo & clues', 'Review'];

export default function ReportWizard({ kind = 'lost', user, theme, onToggleTheme, onLogout, addToast }) {
  const isFound = kind === 'found';
  const draftKey = `campfound-draft-${kind}`;
  const fileRef = useRef(null);

  const [step, setStep] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [meta, setMeta] = useState({ categories: [], locations: [], storageLocations: [] });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null);

  const [form, setForm] = useState(() => {
    const base = {
      itemName: '',
      category: isFound ? 'Calculators' : 'ID Cards',
      brand: '',
      color: '',
      description: '',
      location: 'Central Library',
      customLocation: '',
      date: new Date().toISOString().slice(0, 10),
      time: '',
      storageLocation: 'Submitted to campus security',
      extraInfo: '',
    };
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) || 'null');
      return saved ? { ...base, ...saved } : base;
    } catch {
      return base;
    }
  });

  // Sensitive fields & images are NEVER stored in localStorage draft storage
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [privateDetails, setPrivateDetails] = useState('');
  const [verificationQuestion, setVerificationQuestion] = useState('');
  const [inlineErr, setInlineErr] = useState('');

  useEffect(() => {
    apiRequest('/api/meta').then(setMeta).catch(() => {});
  }, []);

  // Persist ONLY non-sensitive draft fields
  useEffect(() => {
    if (submitted) return;
    try { localStorage.setItem(draftKey, JSON.stringify(form)); } catch {}
  }, [form, draftKey, submitted]);

  const update = (k, v) => { setForm((p) => ({ ...p, [k]: v })); setInlineErr(''); };

  const loadFile = (file) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      addToast('Please upload a PNG, JPG, or WebP photograph.', 'warning');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      addToast('Image must be smaller than 2 MB.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const validateStep = () => {
    if (step === 0) {
      if (form.itemName.trim().length < 2) return 'Please enter the item name.';
      if (form.description.trim().length < 8) return 'Add a short description (at least 8 characters).';
    }
    if (step === 1) {
      if (!form.date) return 'Please select the date.';
      if (form.location === 'Other' && !form.customLocation.trim()) return 'Please specify the custom campus location.';
    }
    return '';
  };

  const goNext = () => {
    const err = validateStep();
    if (err) { setInlineErr(err); return; }
    setInlineErr('');
    setStep((s) => Math.min(3, s + 1));
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setSubmitting(true);
    setInlineErr('');
    try {
      const endpoint = isFound ? '/api/found-items' : '/api/lost-items';
      const payload = isFound
        ? {
            itemName: form.itemName,
            category: form.category,
            description: form.description,
            brand: form.brand,
            color: form.color,
            dateFound: form.date,
            timeFound: form.time,
            location: form.location,
            customLocation: form.customLocation,
            storageLocation: form.storageLocation,
            imageDataUrl,
            extraInfo: form.extraInfo,
            privateDetails,
            verificationQuestion,
          }
        : {
            itemName: form.itemName,
            category: form.category,
            description: form.description,
            brand: form.brand,
            color: form.color,
            dateLost: form.date,
            timeLost: form.time,
            location: form.location,
            customLocation: form.customLocation,
            imageDataUrl,
            extraInfo: form.extraInfo,
            privateDetails,
          };

      const res = await apiRequest(endpoint, { method: 'POST', body: payload });
      try { localStorage.removeItem(draftKey); } catch {}
      setSubmitted(res);
      addToast(res.message, 'success');
    } catch (err) {
      setInlineErr(err.message);
      addToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <UserShell
      user={user}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onLogout={onLogout}
      title={isFound ? 'Report Found Item' : 'Report Lost Item'}
      subtitle="Guided 4-step reporting — drafts stay saved locally (confidential clues are never cached)."
    >
      {submitted ? (
        <motion.div
          className="surface-card wizard-shell"
          style={{ textAlign: 'center', padding: 36 }}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <div className="success-ring" style={{ margin: '0 auto 16px' }}>
            <CheckCircle2 size={40} />
          </div>
          <h2>{isFound ? 'Found Report Published' : 'Lost Report Published'}</h2>
          <p style={{ marginTop: 8, color: 'var(--text-secondary)' }}>
            Report ID: <span className="code-pill">{submitted.item.reportId}</span> · Status: <strong>{submitted.item.status}</strong>
          </p>
          <p style={{ marginTop: 8, fontSize: 14, color: 'var(--success)', fontWeight: 700 }}>
            <Sparkles size={15} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            {submitted.matchCount} potential match(es) detected automatically
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 22, flexWrap: 'wrap' }}>
            <Link to="/student/matches" className="btn btn-lime">Open Smart Match Studio</Link>
            <Link to="/student/my-reports" className="btn btn-ghost">View My Reports</Link>
          </div>
        </motion.div>
      ) : (
        <div className="wizard-shell">
          <div className="wizard-stepper" aria-label="Reporting progress">
            {STEPS.map((label, idx) => (
              <button
                key={label}
                type="button"
                className={`wizard-step-pill ${idx === step ? 'active' : idx < step ? 'done' : ''}`}
                style={{ cursor: idx < step ? 'pointer' : 'default', textAlign: 'left' }}
                onClick={() => idx < step && setStep(idx)}
              >
                <span className="wizard-step-num">{idx < step ? <Check size={13} /> : idx + 1}</span>
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="surface-card" style={{ padding: 26 }}>
            {inlineErr && <div className="inline-alert error" style={{ marginBottom: 16 }} role="alert">{inlineErr}</div>}

            <AnimatePresence mode="wait">
              {step === 0 && (
                <motion.div key="w0" className="form-stack" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.2 }}>
                  <div>
                    <h3 style={{ fontSize: 18, marginBottom: 10 }}>Choose a category</h3>
                    <div className="category-tile-grid">
                      {TILE_OPTIONS.map(({ label, icon: Icon }) => (
                        <button
                          key={label}
                          type="button"
                          className={`category-tile ${form.category === label ? 'selected' : ''}`}
                          onClick={() => update('category', label)}
                        >
                          <Icon size={22} />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <label>Item Name *</label>
                    <input className="input-control no-left-icon" value={form.itemName} onChange={(e) => update('itemName', e.target.value)} placeholder="e.g. Casio fx-991EX Scientific Calculator" />
                  </div>
                  <div className="form-grid-2">
                    <div className="field">
                      <label>Brand (Optional)</label>
                      <input className="input-control no-left-icon" value={form.brand} onChange={(e) => update('brand', e.target.value)} placeholder="e.g. Casio, Wildcraft, Sony" />
                    </div>
                    <div className="field">
                      <label>Colour (Optional)</label>
                      <input className="input-control no-left-icon" value={form.color} onChange={(e) => update('color', e.target.value)} placeholder="e.g. Black, Olive Green" />
                    </div>
                  </div>
                  <div className="field">
                    <label>Description *</label>
                    <textarea className="input-control no-left-icon" value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Describe visible features, model, or condition..." />
                  </div>
                </motion.div>
              )}

              {step === 1 && (
                <motion.div key="w1" className="form-stack" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.2 }}>
                  <h3 style={{ fontSize: 18 }}>Where and when?</h3>
                  <div className="form-grid-2">
                    <div className="field">
                      <label>Campus Building / Location *</label>
                      <select className="input-control no-left-icon" value={form.location} onChange={(e) => update('location', e.target.value)}>
                        {(meta.locations.length ? meta.locations : ['Central Library', 'Other']).map((l) => <option key={l} value={l}>{l}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label>{form.location === 'Other' ? 'Custom Location *' : 'Specific Room / Floor (Optional)'}</label>
                      <input className="input-control no-left-icon" value={form.customLocation} onChange={(e) => update('customLocation', e.target.value)} placeholder="e.g. Room 204, 2nd floor" />
                    </div>
                  </div>
                  <div className="form-grid-2">
                    <div className="field">
                      <label>{isFound ? 'Date Found *' : 'Date Lost *'}</label>
                      <input type="date" className="input-control no-left-icon" value={form.date} onChange={(e) => update('date', e.target.value)} />
                    </div>
                    <div className="field">
                      <label>{isFound ? 'Approximate Time Found' : 'Approximate Time Lost'}</label>
                      <input type="time" className="input-control no-left-icon" value={form.time} onChange={(e) => update('time', e.target.value)} />
                    </div>
                  </div>
                  {isFound && (
                    <div className="field">
                      <label>Current Storage / Collection Location *</label>
                      <select className="input-control no-left-icon" value={form.storageLocation} onChange={(e) => update('storageLocation', e.target.value)}>
                        {(meta.storageLocations.length ? meta.storageLocations : ['With the finder', 'Submitted to the department office', 'Submitted to campus security', 'Submitted to the lost and found collection centre']).map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="field">
                    <label>Additional Location Notes (Optional)</label>
                    <input className="input-control no-left-icon" value={form.extraInfo} onChange={(e) => update('extraInfo', e.target.value)} placeholder="e.g. Near the water dispenser or middle desk row" />
                  </div>
                </motion.div>
              )}

              {step === 2 && (
                <motion.div key="w2" className="form-stack" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.2 }}>
                  <h3 style={{ fontSize: 18 }}>Photograph &amp; confidential verification</h3>
                  <div
                    className={`dropzone-area ${dragging ? 'dragging' : ''}`}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => { e.preventDefault(); setDragging(false); loadFile(e.dataTransfer.files?.[0]); }}
                    onClick={() => fileRef.current?.click()}
                  >
                    <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => loadFile(e.target.files?.[0])} />
                    {imageDataUrl ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                        <img src={imageDataUrl} alt="Item preview" style={{ maxHeight: 180, borderRadius: 12, objectFit: 'cover' }} />
                        <button type="button" className="btn btn-danger btn-sm" onClick={(e) => { e.stopPropagation(); setImageDataUrl(''); }}>
                          <X size={14} /> Remove photo
                        </button>
                      </div>
                    ) : (
                      <>
                        <Upload size={26} style={{ color: 'var(--text-muted)', marginBottom: 6 }} />
                        <div style={{ fontWeight: 700, fontSize: 14 }}>Drag &amp; drop a photo, or click to browse</div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>PNG, JPG, or WebP · Max 2 MB</div>
                      </>
                    )}
                  </div>

                  <div className="confidential-box form-stack">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5 }}>
                      <Lock size={15} /> Private Ownership Details (Never shown publicly)
                    </div>
                    <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      We store these privately so administrators can verify real ownership during claim review. They are never saved in browser drafts.
                    </p>
                    {isFound && (
                      <div className="field">
                        <label>Verification Question for Claimants</label>
                        <input className="input-control no-left-icon" value={verificationQuestion} onChange={(e) => setVerificationQuestion(e.target.value)} placeholder="e.g. Are there any initials etched behind the cover?" />
                      </div>
                    )}
                    <div className="field">
                      <label>{isFound ? 'Hidden Answer / Secret Marks' : 'Private Identifying Details'}</label>
                      <textarea className="input-control no-left-icon" style={{ minHeight: 74 }} value={privateDetails} onChange={(e) => setPrivateDetails(e.target.value)} placeholder="Serial number, scratches, initials, stickers, contents inside..." />
                    </div>
                  </div>
                </motion.div>
              )}

              {step === 3 && (
                <motion.div key="w3" className="form-stack" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.2 }}>
                  <h3 style={{ fontSize: 18 }}>Review your report</h3>
                  <div className="review-summary-grid">
                    <div className="review-summary-box">
                      <strong style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>ITEM</strong>
                      <span><strong>{form.itemName}</strong></span>
                      <span>{form.category}{form.brand ? ` · ${form.brand}` : ''}{form.color ? ` · ${form.color}` : ''}</span>
                    </div>
                    <div className="review-summary-box">
                      <strong style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>WHERE &amp; WHEN</strong>
                      <span>{form.customLocation || form.location}</span>
                      <span>{form.date}{form.time ? ` at ${form.time}` : ''}</span>
                    </div>
                    <div className="review-summary-box" style={{ gridColumn: '1 / -1' }}>
                      <strong style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>DESCRIPTION</strong>
                      <span>{form.description}</span>
                    </div>
                    {isFound && (
                      <div className="review-summary-box" style={{ gridColumn: '1 / -1' }}>
                        <strong style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>CUSTODY</strong>
                        <span>{form.storageLocation}</span>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
              <button type="button" className="btn btn-ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
                <ArrowLeft size={16} /> Previous
              </button>
              {step < 3 ? (
                <button type="button" className="btn btn-forest" onClick={goNext}>
                  Continue <ArrowRight size={16} />
                </button>
              ) : (
                <button type="button" className="btn btn-lime" disabled={submitting} onClick={handleSubmit}>
                  {submitting ? <><Loader2 size={17} className="spin" /> Submitting...</> : <><span>Submit Report</span><Check size={17} /></>}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </UserShell>
  );
}
