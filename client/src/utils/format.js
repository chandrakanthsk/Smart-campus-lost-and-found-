export function statusBadgeClass(status = '') {
  const s = String(status).toLowerCase();
  if (s.includes('strong') || s.includes('recovered') || s.includes('returned') || s.includes('approved') || s === 'verified') return 'badge-recovered';
  if (s.includes('ready')) return 'badge-found';
  if (s.includes('possible') || s.includes('pending') || s.includes('review') || s.includes('evidence') || s.includes('submitted')) return 'badge-matched';
  if (s.includes('rejected') || s.includes('lost') || s.includes('locked')) return 'badge-lost';
  if (s.includes('closed') || s.includes('expired')) return 'badge-closed';
  return 'badge-open';
}

export function formatDateTime(value) {
  if (!value) return '—';
  return String(value).replace('T', ' ').slice(0, 16);
}
