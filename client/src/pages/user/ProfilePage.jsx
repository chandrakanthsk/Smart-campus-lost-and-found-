import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, User as UserIcon, Sun, Moon } from 'lucide-react';
import UserShell from '../../components/UserShell';
import ImageUploadField from '../../components/ImageUploadField';
import { apiRequest } from '../../api';

export default function ProfilePage({ user, theme, onToggleTheme, onLogout, onUserUpdate, addToast }) {
  const [params] = useSearchParams();
  const isSettings = params.get('tab') === 'settings';

  const [form, setForm] = useState({
    fullName: user.fullName || '',
    mobile: user.mobile || '',
    department: user.department || '',
    yearOfStudy: user.yearOfStudy || '',
    section: user.section || '',
    designation: user.designation || '',
    profileImage: user.profileImage || '',
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest('/api/profile', { method: 'PATCH', body: form });
      onUserUpdate(res.user);
      addToast(res.message, 'success');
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
      title={isSettings ? 'Settings' : 'Profile'}
      subtitle="Manage your personal campus contact information and display preferences."
    >
      <div style={{ display: 'grid', gap: 18, maxWidth: 680 }}>
        <div className="surface-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <strong>Appearance</strong>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Switch between Warm Ivory Light and Graphite Dark mode.</div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onToggleTheme}>
            {theme === 'dark' ? <><Sun size={15} /> Light Mode</> : <><Moon size={15} /> Dark Mode</>}
          </button>
        </div>

        <div className="surface-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
            {form.profileImage ? (
              <img src={form.profileImage} alt={user.fullName} className="avatar-circle" style={{ width: 62, height: 62 }} />
            ) : (
              <div className="avatar-fallback" style={{ width: 62, height: 62, fontSize: 22 }}><UserIcon size={26} /></div>
            )}
            <div>
              <h2 style={{ fontSize: 20 }}>{user.fullName}</h2>
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                {user.role === 'faculty' ? 'Faculty' : 'Student'} · {user.identifier} · {user.email}
              </p>
            </div>
          </div>

          <form className="form-stack" onSubmit={handleSave}>
            <ImageUploadField label="Profile Photograph" value={form.profileImage} onChange={(val) => setForm({ ...form, profileImage: val })} addToast={addToast} maxMb={1} />
            <div className="form-grid-2">
              <div className="field"><label>Full Name</label><input className="input-control no-left-icon" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required /></div>
              <div className="field"><label>Phone Number</label><input className="input-control no-left-icon" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></div>
            </div>
            <div className="field"><label>Department</label><input className="input-control no-left-icon" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></div>
            {user.role === 'student' ? (
              <div className="form-grid-2">
                <div className="field"><label>Year of Study</label><input className="input-control no-left-icon" value={form.yearOfStudy} onChange={(e) => setForm({ ...form, yearOfStudy: e.target.value })} /></div>
                <div className="field"><label>Section</label><input className="input-control no-left-icon" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} /></div>
              </div>
            ) : (
              <div className="field"><label>Designation</label><input className="input-control no-left-icon" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-lime" disabled={saving}>
                {saving ? <><Loader2 size={16} className="spin" /> Saving...</> : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </UserShell>
  );
}
