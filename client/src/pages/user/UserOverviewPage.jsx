import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FilePlus2,
  PackageCheck,
  Sparkles,
  ArrowRight,
  MapPin,
  Calendar,
  Check,
  Clock,
  Image as ImageIcon,
} from 'lucide-react';
import UserShell from '../../components/UserShell';
import { apiRequest } from '../../api';
import { statusBadgeClass } from '../../utils/format';

const JOURNEY_STEPS = [
  'Reported',
  'Matched',
  'Claim Submitted',
  'Verified',
  'Ready for Collection',
  'Returned',
];

function stageIndexForClaim(status = '') {
  const s = status.toLowerCase();
  if (s.includes('returned')) return 5;
  if (s.includes('ready')) return 4;
  if (s.includes('approved')) return 3;
  if (s.includes('review') || s.includes('evidence') || s.includes('submitted')) return 2;
  return 1;
}

export default function UserOverviewPage({ user, theme, onToggleTheme, onLogout, addToast }) {
  const [dash, setDash] = useState(null);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiRequest('/api/user/dashboard'),
      apiRequest('/api/claims/mine').catch(() => ({ claims: [] })),
    ])
      .then(([d, c]) => {
        setDash(d);
        setClaims(c.claims || []);
      })
      .catch((err) => addToast(err.message, 'error'))
      .finally(() => setLoading(false));
  }, [addToast]);

  const s = dash?.stats || {};
  const topMatch = dash?.topMatches?.[0] || null;
  const activeClaim = claims[0] || null;
  const activeStage = activeClaim ? stageIndexForClaim(activeClaim.status) : 0;
  const recentFound = (dash?.recentReports || []).filter((r) => r.kind === 'found').slice(0, 3);
  const firstName = String(user.fullName || 'there').split(' ')[0];

  return (
    <UserShell
      user={user}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onLogout={onLogout}
      title="Overview"
    >
      <motion.div
        className="bento-grid"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* A. Personalized Hero */}
        <section className="bento-hero">
          <div>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--lime)' }}>
              Good day, {firstName}
            </span>
            <h2>Lost something? Let&apos;s find it.</h2>
            <p>Report a missing belonging or log an item you picked up on campus. CampFound checks for matches automatically.</p>
            <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
              <Link to="/student/report-lost" className="btn btn-lime">
                <FilePlus2 size={17} /> Report Lost Item
              </Link>
              <Link to="/student/report-found" className="btn" style={{ background: 'rgba(255,255,255,0.12)', color: '#F3F5EE', borderColor: 'rgba(255,255,255,0.22)' }}>
                <PackageCheck size={17} /> Report Found Item
              </Link>
            </div>
          </div>
          <img
            src="/images/campfound-hero-3d.jpg"
            alt=""
            className="bento-hero-art"
            aria-hidden="true"
          />
        </section>

        {/* B. Smart Match Spotlight */}
        <section className="bento-spotlight">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 16 }}>
              <Sparkles size={17} color="var(--success)" /> Match Spotlight
            </h3>
            <Link to="/student/matches" className="text-link" style={{ fontSize: 12.5 }}>Studio</Link>
          </div>

          {loading ? (
            <div className="skeleton-card" style={{ height: 140 }} />
          ) : topMatch ? (
            <>
              <div style={{ padding: 14, borderRadius: 14, background: 'var(--surface-2)', display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="badge badge-found">{topMatch.tier}</span>
                  <span className="match-score-num" style={{ fontSize: 22, fontWeight: 700, color: 'var(--success)' }}>
                    {topMatch.score}%
                  </span>
                </div>
                <strong style={{ fontSize: 15 }}>{topMatch.found_name}</strong>
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Matches your lost report: {topMatch.lost_name}
                </span>
              </div>
              <Link to="/student/matches" className="btn btn-forest btn-sm btn-block" style={{ marginTop: 'auto' }}>
                View Match <ArrowRight size={15} />
              </Link>
            </>
          ) : (
            <div className="empty-state" style={{ padding: '20px 8px', margin: 'auto 0' }}>
              <Sparkles size={22} style={{ opacity: 0.4, marginBottom: 6 }} />
              <div style={{ fontSize: 13 }}>No active matches yet. Your strongest match will appear here once detected.</div>
              <Link to="/student/browse-items" className="text-link" style={{ display: 'inline-block', marginTop: 10, fontSize: 13 }}>
                Explore found items →
              </Link>
            </div>
          )}
        </section>

        {/* C. Compact Tabular Statistics */}
        <div className="bento-stats-row">
          <div className="bento-stat">
            <div className="bento-stat-label">My Lost Reports</div>
            <div className="bento-stat-num num">{loading ? '—' : s.myLostReports ?? 0}</div>
          </div>
          <div className="bento-stat">
            <div className="bento-stat-label">My Found Reports</div>
            <div className="bento-stat-num num">{loading ? '—' : s.myFoundReports ?? 0}</div>
          </div>
          <div className="bento-stat">
            <div className="bento-stat-label">Potential Matches</div>
            <div className="bento-stat-num num" style={{ color: 'var(--success)' }}>{loading ? '—' : s.potentialMatches ?? 0}</div>
          </div>
          <div className="bento-stat">
            <div className="bento-stat-label">Pending Claims</div>
            <div className="bento-stat-num num" style={{ color: 'var(--warning)' }}>{loading ? '—' : s.pendingClaims ?? 0}</div>
          </div>
          <div className="bento-stat">
            <div className="bento-stat-label">Recovered Items</div>
            <div className="bento-stat-num num" style={{ color: 'var(--success)' }}>{loading ? '—' : s.recoveredItems ?? 0}</div>
          </div>
        </div>

        {/* D. Recently Found (Photo-focused) */}
        <section className="bento-found-section surface-card">
          <div className="section-header">
            <h3>Recently found on campus</h3>
            <Link to="/student/browse-items" className="text-link" style={{ fontSize: 13 }}>
              Explore all <ArrowRight size={13} style={{ verticalAlign: 'middle' }} />
            </Link>
          </div>
          {loading ? (
            <div className="skeleton-card" style={{ height: 180 }} />
          ) : recentFound.length === 0 ? (
            <div className="empty-state">No found reports yet.</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14 }}>
              {recentFound.map((item) => (
                <Link key={item.id} to="/student/browse-items" className="market-card" style={{ textDecoration: 'none' }}>
                  <div className="market-photo" style={{ aspectRatio: '4 / 3' }}>
                    {item.imageUrl ? <img src={item.imageUrl} alt={item.itemName} loading="lazy" /> : <ImageIcon size={24} />}
                  </div>
                  <div className="market-card-body" style={{ padding: 12 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{item.itemName}</div>
                    <div className="market-card-meta">
                      <span><MapPin size={12} /> {item.location}</span>
                      <span><Calendar size={12} /> {item.date}</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* E. Recovery Journey */}
        <section className="bento-journey surface-card">
          <div className="section-header">
            <h3>Recovery journey</h3>
            <Link to="/student/my-claims" className="text-link" style={{ fontSize: 13 }}>My claims</Link>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
            {activeClaim
              ? `Tracking ${activeClaim.claimCode} — ${activeClaim.foundName} (${activeClaim.status})`
              : 'Submit a claim on a found item to track every step to safe handover.'}
          </p>
          <div className="journey-track">
            {JOURNEY_STEPS.map((label, idx) => {
              const done = activeClaim ? idx < activeStage : false;
              const current = activeClaim ? idx === activeStage : idx === 0 && (s.myLostReports || 0) > 0;
              return (
                <div key={label} className={`journey-step ${done ? 'done' : current ? 'current' : ''}`}>
                  <span className="journey-dot">{done ? <Check size={13} /> : idx + 1}</span>
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* F. Campus Activity */}
        <section className="bento-activity surface-card">
          <div className="section-header">
            <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Clock size={17} color="var(--text-muted)" /> Recent campus activity
            </h3>
            <Link to="/student/browse-items" className="text-link" style={{ fontSize: 13 }}>Browse marketplace</Link>
          </div>
          {loading ? (
            <div className="skeleton-card" style={{ height: 110 }} />
          ) : (dash?.recentReports || []).length === 0 ? (
            <div className="empty-state">No recent reports to display.</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
              {dash.recentReports.map((r) => (
                <Link key={`${r.kind}-${r.id}`} to="/student/browse-items" style={{ textDecoration: 'none', padding: 14, borderRadius: 14, background: 'var(--surface-2)', border: '1px solid var(--border)', display: 'grid', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span className={`badge ${r.kind === 'found' ? 'badge-found' : 'badge-lost'}`}>{r.kind}</span>
                    <span className={`badge ${statusBadgeClass(r.status)}`}>{r.status}</span>
                  </div>
                  <strong style={{ fontSize: 14.5 }}>{r.itemName}</strong>
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{r.location} · {r.date}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </motion.div>
    </UserShell>
  );
}
