import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Mail,
  ArrowRight,
  ShieldCheck,
  User,
  Lock,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import AuthLayout from '../components/AuthLayout';
import PasswordField from '../components/PasswordField';
import { apiRequest } from '../api';

export default function StudentLoginPage({ theme, onToggleTheme, onAuthSuccess, addToast }) {
  const navigate = useNavigate();
  const [loginType, setLoginType] = useState('user'); // 'user' | 'admin'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [verified, setVerified] = useState(false);

  const isAdmin = loginType === 'admin';

  const switchType = (nextType) => {
    if (nextType === loginType) return;
    setLoginType(nextType);
    setError('');
    setPassword('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!identifier.trim()) {
      setError(
        isAdmin
          ? 'Please enter your admin username or email.'
          : 'Please enter your college email or campus ID.'
      );
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: {
          portalRole: isAdmin ? 'admin' : 'user',
          identifier: identifier.trim(),
          password,
          rememberMe: isAdmin ? false : rememberMe,
        },
      });
      setVerified(true);
      addToast(isAdmin ? 'Admin Login Successful' : data.message || 'Welcome back!', 'success');
      setTimeout(() => {
        onAuthSuccess(data.user);
        navigate(isAdmin ? '/admin/dashboard' : '/student/dashboard', { replace: true });
      }, 420);
    } catch (err) {
      setError(err.message || (isAdmin ? 'Invalid username or password' : 'Invalid credentials.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout variant="student" theme={theme} onToggleTheme={onToggleTheme}>
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        {verified ? (
          <div className="success-panel">
            <motion.div
              className="success-ring"
              style={isAdmin ? { background: 'var(--lavender)', color: '#111315' } : undefined}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
            >
              <CheckCircle2 size={38} />
            </motion.div>
            <h2>{isAdmin ? 'Admin Login Successful' : 'Welcome back!'}</h2>
            <p style={{ marginTop: 6, color: 'var(--text-muted)' }}>
              {isAdmin ? 'Opening admin dashboard...' : 'Opening your recovery hub...'}
            </p>
          </div>
        ) : (
          <>
            <div className="auth-kicker">Campus lost & found</div>
            <h1 className="auth-heading">{isAdmin ? 'Administrator Sign In' : 'Welcome Back'}</h1>
            <p className="auth-sub" style={{ marginBottom: 18 }}>
              {isAdmin
                ? 'Authorized personnel only. Sign in with your admin credentials.'
                : 'Sign in with your student or faculty account.'}
            </p>

            {/* Clean User / Admin Sign-In Type Toggle */}
            <div className="user-type-toggle" role="tablist" aria-label="Sign in type">
              <button
                type="button"
                role="tab"
                aria-selected={!isAdmin}
                className={`type-pill-btn ${!isAdmin ? 'active' : ''}`}
                onClick={() => switchType('user')}
              >
                <User size={16} />
                <span>Student / Faculty</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isAdmin}
                className={`type-pill-btn ${isAdmin ? 'active' : ''}`}
                
                onClick={() => switchType('admin')}
              >
                <ShieldCheck size={16} />
                <span>Admin</span>
              </button>
            </div>

            <form className="form-stack" onSubmit={handleSubmit} noValidate>
              {error && (
                <div className="inline-alert error" role="alert">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{error}</span>
                </div>
              )}

              <div className="field">
                <label htmlFor="login-identifier">
                  {isAdmin ? 'Admin Username or Email' : 'College Email or ID'}
                </label>
                <div className="input-wrap">
                  <span className="input-icon">
                    {isAdmin ? <ShieldCheck size={17} /> : <Mail size={17} />}
                  </span>
                  <input
                    id="login-identifier"
                    type="text"
                    className="input-control"
                    value={identifier}
                    onChange={(e) => { setIdentifier(e.target.value); setError(''); }}
                    placeholder={
                      isAdmin
                        ? 'admin or admin@campfound.local'
                        : 'College email or campus ID'
                    }
                    autoComplete="username"
                    required
                  />
                </div>
              </div>

              <PasswordField
                id="login-password"
                label="Password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                placeholder={isAdmin ? 'Enter administrator password' : 'Enter your password'}
                autoComplete="current-password"
              />

              {!isAdmin && (
                <div className="form-row-between">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <span>Remember me</span>
                  </label>
                  <Link to="/forgot-password" className="text-link">Forgot password?</Link>
                </div>
              )}

              <button
                type="submit"
                className={`btn btn-block ${isAdmin ? 'btn-lavender' : 'btn-lime'}`}
                style={{ minHeight: 50, marginTop: 4 }}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="spin" />
                    <span>{isAdmin ? 'Verifying...' : 'Signing in...'}</span>
                  </>
                ) : isAdmin ? (
                  <>
                    <Lock size={16} />
                    <span>Login as Admin</span>
                    <ArrowRight size={17} />
                  </>
                ) : (
                  <>
                    <span>Sign in</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            {!isAdmin ? (
              <div className="auth-register-line">
                New to CampFound? <Link to="/register" className="text-link">Create Account</Link>
              </div>
            ) : (
              <div className="auth-register-line" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                First time here?{' '}
                <Link to="/admin/login?mode=activate" className="text-link">
                  Create Admin Account
                </Link>
              </div>
            )}
          </>
        )}
      </motion.div>
    </AuthLayout>
  );
}
