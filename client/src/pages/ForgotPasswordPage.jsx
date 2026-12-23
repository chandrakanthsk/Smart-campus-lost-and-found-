import React, { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { KeyRound, Mail, ArrowLeft, ArrowRight, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import AuthLayout from '../components/AuthLayout';
import PasswordField from '../components/PasswordField';
import { apiRequest } from '../api';

export default function ForgotPasswordPage({ theme, onToggleTheme, addToast }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [devUrl, setDevUrl] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e) => {
    e.preventDefault();
    setError(''); setMessage(''); setDevUrl('');
    if (!identifier.trim()) { setError('Please enter your college email or ID.'); return; }
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/forgot-password', { method: 'POST', body: { identifier: identifier.trim() } });
      setMessage(data.message);
      if (data.devRecoveryUrl) setDevUrl(data.devRecoveryUrl);
    } catch (err) {
      setError(err.message);
    } finally { setLoading(false); }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError(''); setMessage('');
    if (password !== confirmPassword) { setError('Passwords do not match.'); return; }
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/reset-password', { method: 'POST', body: { token, password, confirmPassword } });
      setMessage(data.message);
      addToast('Password updated!', 'success');
      setTimeout(() => navigate('/', { replace: true }), 1300);
    } catch (err) {
      setError(err.message);
    } finally { setLoading(false); }
  };

  return (
    <AuthLayout variant="student" theme={theme} onToggleTheme={onToggleTheme}>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28 }}>
        <div style={{ width: 46, height: 46, borderRadius: 14, background: 'var(--sage)', color: 'var(--forest)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
          <KeyRound size={22} />
        </div>
        <h1 className="auth-heading">{token ? 'Set new password' : 'Reset password'}</h1>
        <p className="auth-sub">{token ? 'Choose a strong password for your CampFound account.' : 'Enter your college email or ID to receive a recovery link.'}</p>

        {token ? (
          <form className="form-stack" onSubmit={handleReset} noValidate>
            {error && <div className="inline-alert error"><AlertCircle size={16} /> <span>{error}</span></div>}
            {message && <div className="inline-alert success"><CheckCircle2 size={16} /> <span>{message}</span></div>}
            <PasswordField id="np-pwd" label="New Password" value={password} onChange={(e) => setPassword(e.target.value)} showStrength autoComplete="new-password" />
            <PasswordField id="np-cpwd" label="Confirm New Password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" />
            <button type="submit" className="btn btn-lime btn-block" disabled={loading}>
              {loading ? <><Loader2 size={17} className="spin" /> Updating...</> : 'Update Password'}
            </button>
          </form>
        ) : (
          <form className="form-stack" onSubmit={handleRequest} noValidate>
            {error && <div className="inline-alert error"><AlertCircle size={16} /> <span>{error}</span></div>}
            {message && <div className="inline-alert success"><CheckCircle2 size={16} /> <span>{message}</span></div>}
            {devUrl && (
              <div className="confidential-box" style={{ fontSize: 13 }}>
                <strong>Development Recovery Link:</strong>{' '}
                <Link to={devUrl} className="text-link">Open Reset Form <ArrowRight size={13} style={{ verticalAlign: 'middle' }} /></Link>
              </div>
            )}
            <div className="field">
              <label htmlFor="fp-id">College Email or ID</label>
              <div className="input-wrap">
                <span className="input-icon"><Mail size={17} /></span>
                <input id="fp-id" className="input-control" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="name@bitsathy.ac.in" required />
              </div>
            </div>
            <button type="submit" className="btn btn-lime btn-block" disabled={loading}>
              {loading ? <><Loader2 size={17} className="spin" /> Generating...</> : 'Send Recovery Link'}
            </button>
          </form>
        )}

        <div className="auth-register-line">
          <Link to="/" className="text-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <ArrowLeft size={14} /> Back to Sign In
          </Link>
        </div>
      </motion.div>
    </AuthLayout>
  );
}
