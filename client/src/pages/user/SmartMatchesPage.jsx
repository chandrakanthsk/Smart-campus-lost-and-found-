import React, { useState, useEffect, useCallback } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Sparkles, Check, Minus, Image as ImageIcon, Eye, CheckCircle2, Info } from 'lucide-react';
import UserShell from '../../components/UserShell';
import ItemDetailModal from '../../components/ItemDetailModal';
import ClaimModal from '../../components/ClaimModal';
import { apiRequest } from '../../api';
import { statusBadgeClass } from '../../utils/format';

export default function SmartMatchesPage({ user, theme, onToggleTheme, onLogout, addToast }) {
  const [matches, setMatches] = useState([]);
  const [config, setConfig] = useState(null);
  const [tier, setTier] = useState('all');
  const [loading, setLoading] = useState(true);
  const [detailItem, setDetailItem] = useState(null);
  const [claimPair, setClaimPair] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = tier === 'all' ? '' : `&tier=${encodeURIComponent(tier)}`;
      const res = await apiRequest(`/api/matches?minScore=40${qs}`);
      setMatches(res.matches || []);
      setConfig(res.config);
    } catch (err) {
      addToast(err.message, 'error');
    } finally { setLoading(false); }
  }, [tier, addToast]);

  useEffect(() => { load(); }, [load]);

  const w = config?.weights || { name: 25, category: 20, description: 20, location: 15, brand: 5, color: 5, datetime: 10 };

  return (
    <UserShell
      user={user}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onLogout={onLogout}
      title="Smart Match Studio"
      subtitle="Side-by-side rule-based weighted comparison — matching scores assist discovery and are never proof of ownership."
    >
      <div className="surface-card" style={{ marginBottom: 18, background: 'var(--sage)', borderColor: 'rgba(18,60,53,0.14)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13.5, color: '#123C35', marginBottom: 8 }}>
          <Info size={16} /> Rule-Based Weighted Similarity Engine (100% Total)
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          {[`Name ${w.name}%`, `Category ${w.category}%`, `Description ${w.description}%`, `Location ${w.location}%`, `Date & Time ${w.datetime}%`, `Brand ${w.brand}%`, `Colour ${w.color}%`].map((lbl) => (
            <span key={lbl} className="code-pill" style={{ background: '#FFFFFF', color: '#123C35' }}>{lbl}</span>
          ))}
        </div>
      </div>

      <div className="dash-tabs" style={{ marginBottom: 18 }}>
        {['all', 'Strong Match', 'Possible Match', 'Low Match'].map((t) => (
          <button key={t} type="button" className={`dash-tab ${tier === t ? 'active' : ''}`} onClick={() => setTier(t)}>
            {t === 'all' ? 'All Matches' : t}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="skeleton-card" />
      ) : matches.length === 0 ? (
        <div className="surface-card empty-state">
          <Sparkles size={28} style={{ opacity: 0.35, marginBottom: 8 }} />
          <h3>No matches detected yet</h3>
          <p style={{ marginTop: 4 }}>Whenever a matching opposite report is submitted or edited, CampFound surfaces it right here.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 18 }}>
          {matches.map((m) => {
            const isStrong = m.tier === 'Strong Match';
            const isPossible = m.tier === 'Possible Match';
            const attrs = [
              { label: 'Item Name', val: m.breakdown?.name },
              { label: 'Category', val: m.breakdown?.category },
              { label: 'Description', val: m.breakdown?.description },
              { label: 'Location', val: m.breakdown?.location },
              { label: 'Date & Time', val: m.breakdown?.datetime },
              { label: 'Brand', val: m.breakdown?.brand },
              { label: 'Colour', val: m.breakdown?.color },
            ];
            return (
              <article key={m.id} className="studio-card">
                <div className="studio-compare">
                  {/* Lost */}
                  <div className="studio-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="badge badge-lost">Lost</span>
                      <span className="code-pill">{m.lostItem.reportId}</span>
                    </div>
                    <div className="studio-photo">
                      {m.lostItem.imageUrl ? <img src={m.lostItem.imageUrl} alt={m.lostItem.itemName} loading="lazy" /> : <ImageIcon size={26} />}
                    </div>
                    <strong style={{ fontSize: 15.5 }}>{m.lostItem.itemName}</strong>
                    <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{m.lostItem.category} · {m.lostItem.location} · {m.lostItem.date}</span>
                  </div>

                  {/* Central Similarity Dial */}
                  <div className="studio-score-dial">
                    <div className={`dial-ring ${isStrong ? 'strong' : isPossible ? 'possible' : ''}`}>
                      <span className="match-score-num" style={{ fontSize: 24 }}>{m.score}%</span>
                      <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>SIMILAR</span>
                    </div>
                    <span className={`badge ${statusBadgeClass(m.tier)}`}>{m.tier}</span>
                  </div>

                  {/* Found */}
                  <div className="studio-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="badge badge-found">Found</span>
                      <span className="code-pill">{m.foundItem.reportId}</span>
                    </div>
                    <div className="studio-photo">
                      {m.foundItem.imageUrl ? <img src={m.foundItem.imageUrl} alt={m.foundItem.itemName} loading="lazy" /> : <ImageIcon size={26} />}
                    </div>
                    <strong style={{ fontSize: 15.5 }}>{m.foundItem.itemName}</strong>
                    <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{m.foundItem.category} · {m.foundItem.location} · {m.foundItem.date}</span>
                  </div>
                </div>

                <div className="attr-compare-grid">
                  {attrs.map((a) => {
                    const hit = a.val !== null && a.val !== undefined && a.val >= 60;
                    return (
                      <div key={a.label} className={`attr-chip ${hit ? 'match' : ''}`}>
                        <span>{a.label}</span>
                        <span className="num" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          {hit ? <Check size={12} /> : <Minus size={12} />}
                          {a.val === null || a.val === undefined ? 'N/A' : `${a.val}%`}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{m.explanation}</p>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDetailItem({ ...m.foundItem, kind: 'found' })}>
                    <Eye size={14} /> View Details
                  </button>
                  {m.foundItem.status !== 'Returned' && (
                    <button type="button" className="btn btn-lime btn-sm" onClick={() => setClaimPair({ found: { ...m.foundItem, kind: 'found' }, lostId: m.lostItem.id })}>
                      <CheckCircle2 size={14} /> Submit Ownership Claim
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {detailItem && <ItemDetailModal item={detailItem} onClose={() => setDetailItem(null)} onClaim={(it) => { setDetailItem(null); setClaimPair({ found: it, lostId: '' }); }} />}
      </AnimatePresence>
      <ClaimModal foundItem={claimPair?.found} defaultLostId={claimPair?.lostId} user={user} onClose={() => setClaimPair(null)} onSubmitted={load} addToast={addToast} />
    </UserShell>
  );
}
