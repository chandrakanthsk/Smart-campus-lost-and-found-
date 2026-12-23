import React, { useState, useEffect, useCallback } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Search, Grid2x2, List, MapPin, Calendar, X, Image as ImageIcon } from 'lucide-react';
import UserShell from '../../components/UserShell';
import ItemDetailModal from '../../components/ItemDetailModal';
import ClaimModal from '../../components/ClaimModal';
import { apiRequest } from '../../api';
import { statusBadgeClass } from '../../utils/format';

export default function BrowseItemsPage({ user, theme, onToggleTheme, onLogout, addToast }) {
  const [meta, setMeta] = useState({ categories: [], locations: [], lostStatuses: [], foundStatuses: [] });
  const [filters, setFilters] = useState({ q: '', type: 'all', category: 'all', location: 'all', status: 'all', dateFrom: '', dateTo: '', sort: 'newest' });
  const [viewMode, setViewMode] = useState('grid');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [detailItem, setDetailItem] = useState(null);
  const [detailHistory, setDetailHistory] = useState([]);
  const [claimItem, setClaimItem] = useState(null);

  useEffect(() => { apiRequest('/api/meta').then(setMeta).catch(() => {}); }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ ...filters, page: String(page), limit: '12' });
      setResult(await apiRequest(`/api/browse?${qs.toString()}`));
    } catch (err) {
      addToast(err.message, 'error');
    } finally { setLoading(false); }
  }, [filters, page, addToast]);

  useEffect(() => { const t = setTimeout(load, 160); return () => clearTimeout(t); }, [load]);

  const setF = (k, v) => { setFilters((p) => ({ ...p, [k]: v })); setPage(1); };
  const clear = () => { setFilters({ q: '', type: 'all', category: 'all', location: 'all', status: 'all', dateFrom: '', dateTo: '', sort: 'newest' }); setPage(1); };

  const openDetail = async (item) => {
    setDetailItem(item);
    setDetailHistory([]);
    try {
      const res = await apiRequest(`/api/items/detail/${item.kind}/${item.id}`);
      setDetailItem(res.item);
      setDetailHistory(res.history || []);
    } catch {}
  };

  const allStatuses = [...new Set([...(meta.lostStatuses || []), ...(meta.foundStatuses || [])])];

  return (
    <UserShell user={user} theme={theme} onToggleTheme={onToggleTheme} onLogout={onLogout} title="Explore Items">
      <div className="market-hero">
        <h2>Discover what has been found.</h2>
        <p>Browse real campus lost &amp; found reports. Filter by category, building, date, or status.</p>
      </div>

      {/* Intelligent Search + Tabs */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <div className="input-wrap" style={{ flex: 1, minWidth: 240 }}>
          <span className="input-icon"><Search size={18} /></span>
          <input className="input-control" style={{ minHeight: 50, borderRadius: 999 }} placeholder="Search calculator, ID card, brand, colour, building, or report ID..." value={filters.q} onChange={(e) => setF('q', e.target.value)} />
        </div>
        <div className="dash-tabs">
          {['all', 'lost', 'found'].map((t) => (
            <button key={t} type="button" className={`dash-tab ${filters.type === t ? 'active' : ''}`} onClick={() => setF('type', t)} style={{ textTransform: 'capitalize' }}>
              {t === 'all' ? 'All' : t}
            </button>
          ))}
        </div>
      </div>

      {/* Visual Category Chips */}
      <div className="chip-scroll" style={{ marginBottom: 12 }}>
        <button type="button" className={`filter-chip ${filters.category === 'all' ? 'active' : ''}`} onClick={() => setF('category', 'all')}>All Categories</button>
        {meta.categories.map((c) => (
          <button key={c} type="button" className={`filter-chip ${filters.category === c ? 'active' : ''}`} onClick={() => setF('category', c)}>{c}</button>
        ))}
      </div>

      {/* Secondary Filter Row */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 18 }}>
        <select className="input-control no-left-icon" style={{ width: 'auto', minHeight: 40 }} value={filters.location} onChange={(e) => setF('location', e.target.value)}>
          <option value="all">All Locations</option>
          {meta.locations.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
        <select className="input-control no-left-icon" style={{ width: 'auto', minHeight: 40 }} value={filters.status} onChange={(e) => setF('status', e.target.value)}>
          <option value="all">All Statuses</option>
          {allStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input type="date" className="input-control no-left-icon" style={{ width: 'auto', minHeight: 40 }} value={filters.dateFrom} onChange={(e) => setF('dateFrom', e.target.value)} aria-label="From date" />
        <select className="input-control no-left-icon" style={{ width: 'auto', minHeight: 40 }} value={filters.sort} onChange={(e) => setF('sort', e.target.value)}>
          <option value="newest">Recently Added</option>
          <option value="oldest">Oldest First</option>
        </select>
        <button type="button" className="btn btn-ghost btn-sm" onClick={clear}><X size={14} /> Clear</button>
        <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>{result.total} result(s)</span>
        <button type="button" className={`icon-btn`} style={{ background: viewMode === 'grid' ? 'var(--lime)' : undefined, color: viewMode === 'grid' ? '#101513' : undefined }} onClick={() => setViewMode('grid')} aria-label="Grid view"><Grid2x2 size={16} /></button>
        <button type="button" className={`icon-btn`} style={{ background: viewMode === 'list' ? 'var(--lime)' : undefined, color: viewMode === 'list' ? '#101513' : undefined }} onClick={() => setViewMode('list')} aria-label="List view"><List size={16} /></button>
      </div>

      {loading ? (
        <div className="market-grid">{[1, 2, 3, 4].map((n) => <div key={n} className="skeleton-card" />)}</div>
      ) : result.items.length === 0 ? (
        <div className="surface-card empty-state">
          <Search size={28} style={{ opacity: 0.35, marginBottom: 8 }} />
          <h3>No matching items found</h3>
          <p style={{ marginTop: 4 }}>Try clearing filters or broadening your search terms.</p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="market-grid">
          {result.items.map((item) => (
            <article key={`${item.kind}-${item.id}`} className="market-card">
              <div className="market-photo">
                {item.imageUrl ? <img src={item.imageUrl} alt={item.itemName} loading="lazy" /> : <ImageIcon size={30} />}
                <div className="market-photo-badges">
                  <span className={`badge ${item.kind === 'found' ? 'badge-found' : 'badge-lost'}`} style={{ backdropFilter: 'blur(8px)' }}>{item.kind}</span>
                  <span className={`badge ${statusBadgeClass(item.status)}`} style={{ backdropFilter: 'blur(8px)' }}>{item.status}</span>
                </div>
              </div>
              <div className="market-card-body">
                <span className="code-pill" style={{ width: 'fit-content' }}>{item.reportId}</span>
                <div className="market-card-title">{item.itemName}</div>
                <div className="market-card-meta">
                  <span><strong>{item.category}</strong>{item.brand ? ` · ${item.brand}` : ''}{item.color ? ` · ${item.color}` : ''}</span>
                  <span><MapPin size={12} /> {item.location}</span>
                  <span><Calendar size={12} /> {item.date}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 6 }}>
                  <button type="button" className="btn btn-ghost btn-sm" style={{ flex: 1 }} onClick={() => openDetail(item)}>View Details</button>
                  {item.kind === 'found' && item.status !== 'Returned' && (
                    <button type="button" className="btn btn-lime btn-sm" style={{ flex: 1 }} onClick={() => setClaimItem(item)}>Claim</button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="table-card">
          <table className="data-table">
            <thead><tr><th>Report</th><th>Item</th><th>Type</th><th>Category</th><th>Location</th><th>Date</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {result.items.map((item) => (
                <tr key={`${item.kind}-${item.id}`}>
                  <td><span className="code-pill">{item.reportId}</span></td>
                  <td><strong>{item.itemName}</strong></td>
                  <td><span className={`badge ${item.kind === 'found' ? 'badge-found' : 'badge-lost'}`}>{item.kind}</span></td>
                  <td>{item.category}</td>
                  <td>{item.location}</td>
                  <td>{item.date}</td>
                  <td><span className={`badge ${statusBadgeClass(item.status)}`}>{item.status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openDetail(item)}>Details</button>
                      {item.kind === 'found' && item.status !== 'Returned' && (
                        <button type="button" className="btn btn-lime btn-sm" onClick={() => setClaimItem(item)}>Claim</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result.totalPages > 1 && (
        <div className="pagination-row">
          <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="num" style={{ fontSize: 13, color: 'var(--text-muted)' }}>Page {page} of {result.totalPages}</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={page >= result.totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}

      <AnimatePresence>
        {detailItem && (
          <ItemDetailModal item={detailItem} history={detailHistory} onClose={() => setDetailItem(null)} onClaim={(it) => { setDetailItem(null); setClaimItem(it); }} />
        )}
      </AnimatePresence>
      <ClaimModal foundItem={claimItem} user={user} onClose={() => setClaimItem(null)} onSubmitted={load} addToast={addToast} />
    </UserShell>
  );
}
