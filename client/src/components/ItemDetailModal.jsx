import React from 'react';
import { motion } from 'framer-motion';
import { X, MapPin, Calendar, Clock, Tag, Palette, PackageCheck, ShieldAlert } from 'lucide-react';
import { statusBadgeClass, formatDateTime } from '../utils/format';

export default function ItemDetailModal({ item, history = [], onClose, onClaim }) {
  if (!item) return null;
  const isFound = item.kind === 'found';
  const canClaim = isFound && item.status !== 'Returned';

  return (
    <div className="drawer-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={item.itemName}>
      <motion.div
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="modal-head" style={{ marginBottom: 0 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              <span className={`badge ${isFound ? 'badge-found' : 'badge-lost'}`}>{isFound ? 'Found' : 'Lost'}</span>
              <span className={`badge ${statusBadgeClass(item.status)}`}>{item.status}</span>
              <span className="code-pill">{item.reportId}</span>
            </div>
            <h2 style={{ fontSize: 22 }}>{item.itemName}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close drawer">
            <X size={18} />
          </button>
        </div>

        <div className="market-photo" style={{ borderRadius: 16, aspectRatio: '16 / 10' }}>
          {item.imageUrl ? (
            <img src={item.imageUrl} alt={item.itemName} />
          ) : (
            <span style={{ fontSize: 13 }}>No photograph attached</span>
          )}
        </div>

        <p style={{ fontSize: 14.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{item.description}</p>

        <div className="surface-card" style={{ padding: 16, display: 'grid', gap: 8, fontSize: 13.5 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Tag size={15} color="var(--text-muted)" /> <strong>Category:</strong> {item.category}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><MapPin size={15} color="var(--text-muted)" /> <strong>Location:</strong> {item.location}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Calendar size={15} color="var(--text-muted)" /> <strong>Date:</strong> {item.date}</div>
          {item.time && <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Clock size={15} color="var(--text-muted)" /> <strong>Time:</strong> {item.time}</div>}
          {item.brand && <div><strong>Brand:</strong> {item.brand}</div>}
          {item.color && <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Palette size={15} color="var(--text-muted)" /> <strong>Colour:</strong> {item.color}</div>}
          {isFound && item.storageLocation && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><PackageCheck size={15} color="var(--text-muted)" /> <strong>Custody:</strong> {item.storageLocation}</div>
          )}
          <div><strong>Reported by:</strong> {item.reporterName}</div>
        </div>

        {item.extraInfo && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', padding: 12, borderRadius: 12, background: 'var(--surface-2)' }}>
            <strong>Additional Notes:</strong> {item.extraInfo}
          </div>
        )}

        {item.privateDetails && (
          <div className="confidential-box" style={{ display: 'flex', gap: 8, fontSize: 13 }}>
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Private Details (Owner / Admin only)</strong>
              <div>{item.privateDetails}</div>
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div>
            <h4 style={{ fontSize: 13.5, marginBottom: 8 }}>Status History</h4>
            <div style={{ display: 'grid', gap: 6 }}>
              {history.map((h, i) => (
                <div key={i} className="history-mini-row">
                  <span className={`badge ${statusBadgeClass(h.new_status)}`}>{h.new_status}</span>
                  <span>{h.reason || 'Updated'}</span>
                  <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--text-muted)' }}>{formatDateTime(h.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ marginTop: 'auto', display: 'flex', gap: 10, paddingTop: 10 }}>
          <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>Close</button>
          {canClaim && onClaim && (
            <button type="button" className="btn btn-lime" style={{ flex: 1.4 }} onClick={() => onClaim(item)}>
              Claim This Item
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
