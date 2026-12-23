import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Mail,
  Lock,
  KeyRound,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Check,
  Sun,
  Moon,
  Landmark,
} from 'lucide-react';
import RelayLogo from '../components/RelayLogo';
import { apiRequest } from '../api';

function evaluateAdminPassphrase(pwd = '') {
  const len = pwd.length;
  const hasMix = /[a-z]/.test(pwd) && /[A-Z]/.test(pwd);
  const hasDigit = /[0-9]/.test(pwd);
  const hasSym = /[^A-Za-z0-9]/.test(pwd);
  const isPassphrase = len >= 16;

  let score = 0;
  if (len >= 12) score += 1;
  if (hasMix || len >= 16) score += 1;
  if (hasDigit || hasSym) score += 1;
  if (len >= 20 || (len >= 12 && hasMix && hasDigit && hasSym)) score += 1;

  const meta = [
    { label: 'Too short (min 12)', color: '#EF4444' },
    { label: 'Fair', color: '#D97706' },
    { label: 'Good', color: '#6366F1' },
    { label: 'Strong', color: '#10B981' },
    { label: 'Very Strong', color: '#059669' },
  ][score];

  return { score, isPassphrase, lengthOk: len >= 12, ...meta };
}

function SecretInput({ id, label, value, onChange, placeholder, autoComplete = 'off', readOnly = false, icon: Icon = Lock }) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <span className="input-icon"><Icon size={17} /></span>
        <input
          id={id}
          type={show ? 'text' : 'password'}
          className="input-control has-right-btn"
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          readOnly={readOnly}
          required
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? `Hide ${label}` : `Show ${label}`}
        >
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  );
}

function formatCountdown(totalSeconds) {
  const s = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const ACTIVATION_STEPS = ['Identity Verification', 'Password Creation', 'Account Activated'];

export default function AdminLoginPage({ theme, onToggleTheme, onAuthSuccess, addToast }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState(params.get('mode') === 'activate' ? 'activate' : 'signin');

  // Sign In state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginDone, setLoginDone] = useState(false);

  // 3-step Activation state
  const [actStep, setActStep] = useState(0); // 0 | 1 | 2
  const [invEmail, setInvEmail] = useState('');
  const [secretCode, setSecretCode] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [actError, setActError] = useState('');
  const [actLoading, setActLoading] = useState(false);
  const [cooldownUntilMs, setCooldownUntilMs] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [cooldownReason, setCooldownReason] = useState('COOLDOWN');

  const applyCooldown = (retryAfterSeconds, cooldownUntil, reason = 'COOLDOWN') => {
    let targetMs = 0;
    if (cooldownUntil) {
      const parsed = new Date(cooldownUntil).getTime();
      if (Number.isFinite(parsed) && parsed > Date.now()) {
        targetMs = parsed;
      }
    }
    if (!targetMs && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
      targetMs = Date.now() + Math.ceil(retryAfterSeconds) * 1000;
    }
    if (targetMs > Date.now()) {
      setCooldownReason(reason);
      setCooldownUntilMs(targetMs);
      setCooldownSeconds(Math.max(1, Math.ceil((targetMs - Date.now()) / 1000)));
      return true;
    }
    return false;
  };

  const clearCooldown = () => {
    setCooldownUntilMs(0);
    setCooldownSeconds(0);
    setCooldownReason('COOLDOWN');
  };

  // Live 1-second countdown synced to target timestamp so throttling doesn't drift
  useEffect(() => {
    if (!cooldownUntilMs) return undefined;
    const tick = () => {
      const remaining = Math.ceil((cooldownUntilMs - Date.now()) / 1000);
      if (remaining <= 0) {
        clearCooldown();
        setActError('');
        return;
      }
      setCooldownSeconds(remaining);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [cooldownUntilMs]);

  const checkCooldownStatus = async (emailToCheck = '') => {
    try {
      const qs = emailToCheck.trim() ? `?email=${encodeURIComponent(emailToCheck.trim())}` : '';
      const res = await apiRequest(`/api/admin-activation/cooldown${qs}`);
      if (res?.coolingDown && applyCooldown(res.retryAfterSeconds, res.cooldownUntil, res.code || 'COOLDOWN')) {
        setActError('');
      } else if (!res?.coolingDown && cooldownUntilMs) {
        clearCooldown();
      }
    } catch {
      // Ignore silent status check failures
    }
  };

  // On mount, check if a valid server-side activation session or active cooldown already exists
  useEffect(() => {
    if (mode !== 'activate') return;
    apiRequest('/api/admin-activation/session')
      .then((res) => {
        if (res.active && res.authorizedEmail) {
          setVerifiedEmail(res.authorizedEmail);
          setActError('');
          clearCooldown();
          setActStep(1);
        } else {
          checkCooldownStatus(invEmail);
        }
      })
      .catch(() => {});
  }, [mode]);

  const strength = evaluateAdminPassphrase(newPassword);

  const handleModeSwitch = async (next) => {
    setMode(next);
    setLoginError('');
    setActError('');
    if (next === 'signin' && actStep === 1) {
      await apiRequest('/api/admin-activation/cancel', { method: 'POST' }).catch(() => {});
      setActStep(0);
      setVerifiedEmail('');
    }
  };

  // Sign In submit
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    if (!loginEmail.trim() || !loginPassword) {
      setLoginError('Please enter your admin email address and password.');
      return;
    }

    setLoginLoading(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: {
          portalRole: 'admin',
          identifier: loginEmail.trim(),
          password: loginPassword,
          rememberMe,
        },
      });
      setLoginDone(true);
      addToast('Admin Login Successful', 'success');
      setTimeout(() => {
        onAuthSuccess(data.user);
        navigate('/admin/dashboard', { replace: true });
      }, 420);
    } catch (err) {
      setLoginError(err.message || 'Invalid username or password');
    } finally {
      setLoginLoading(false);
    }
  };

  // Step 1: Verify Email + Publisher Secret Code
  const handleVerify = async (e) => {
    e.preventDefault();
    if (cooldownSeconds > 0) return;
    setActError('');
    if (!invEmail.trim() || !secretCode.trim()) {
      setActError('Invalid Admin Secret Code');
      return;
    }

    setActLoading(true);
    try {
      const res = await apiRequest('/api/admin-activation/verify', {
        method: 'POST',
        body: { email: invEmail.trim(), secretCode: secretCode.trim() },
      });
      setVerifiedEmail(res.authorizedEmail);
      setSecretCode('');
      setActError('');
      clearCooldown();
      setActStep(1);
      addToast('Invitation Verified Successfully', 'success');
    } catch (err) {
      if (err.status === 429 && applyCooldown(err.retryAfterSeconds, err.cooldownUntil, err.code || 'COOLDOWN')) {
        setActError('');
      } else {
        setActError(err.message || 'Invalid Admin Secret Code');
      }
    } finally {
      setActLoading(false);
    }
  };

  // Step 2: Create Admin Account
  const handleComplete = async (e) => {
    e.preventDefault();
    setActError('');
    if (fullName.trim().length < 2) {
      setActError('Please enter your full name.');
      return;
    }
    if (newPassword.length < 12) {
      setActError('Admin password must be at least 12 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setActError('Passwords do not match.');
      return;
    }

    setActLoading(true);
    try {
      const res = await apiRequest('/api/admin-activation/complete', {
        method: 'POST',
        body: { fullName: fullName.trim(), password: newPassword, confirmPassword },
      });
      setVerifiedEmail(res.email);
      setNewPassword('');
      setConfirmPassword('');
      setActStep(2);
      addToast('Administrator Account Activated', 'success');
    } catch (err) {
      setActError(err.message);
      if (err.code === 'ACTIVATION_SESSION_REQUIRED') {
        setActStep(0);
      }
    } finally {
      setActLoading(false);
    }
  };

  const handleContinueToLogin = () => {
    setLoginEmail(verifiedEmail); // prefill email ONLY
    setLoginPassword(''); // NEVER prefill password
    setActStep(0);
    setMode('signin');
  };

  return (
    <div className={`admin-invite-shell ${theme === 'dark' ? 'is-dark' : ''}`}>
      {/* Header */}
      <header className="admin-invite-header">
        <Link to="/" style={{ textDecoration: 'none' }}>
          <RelayLogo size={36} inverse={theme === 'dark'} adminTone={theme === 'dark'} />
        </Link>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </header>

      <main className="admin-invite-main">
        <motion.section
          className="admin-invite-card"
          aria-label="Administrator Authentication"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* Segmented Mode Selector (hidden on final success screen) */}
          {!(mode === 'activate' && actStep === 2) && !loginDone && (
            <div className="admin-seg-track" role="tablist" aria-label="Administrator options">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                className={`admin-seg-btn ${mode === 'signin' ? 'active' : ''}`}
                onClick={() => handleModeSwitch('signin')}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'activate'}
                className={`admin-seg-btn ${mode === 'activate' ? 'active' : ''}`}
                onClick={() => handleModeSwitch('activate')}
              >
                Create Admin Account
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            {/* ==================== SIGN IN ==================== */}
            {mode === 'signin' && (
              <motion.div key="adm-signin" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.2 }}>
                {loginDone ? (
                  <div className="success-panel">
                    <motion.div className="admin-success-ring" initial={{ scale: 0 }} animate={{ scale: 1 }}>
                      <CheckCircle2 size={40} />
                    </motion.div>
                    <h2>Admin Login Successful</h2>
                    <p style={{ marginTop: 6, color: 'var(--adm-muted)' }}>Redirecting to admin dashboard...</p>
                  </div>
                ) : (
                  <>
                    <div className="admin-card-head">
                      <div className="admin-shield-circle">
                        <img src="/images/admin-shield.jpg" alt="3D security shield illustration" />
                      </div>
                      <h1>Administrator Portal</h1>
                      <p>Authorized personnel only</p>
                    </div>

                    <form className="form-stack" onSubmit={handleLogin} noValidate>
                      {loginError && (
                        <div className="inline-alert error" role="alert">
                          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                          <span>{loginError}</span>
                        </div>
                      )}

                      <div className="field">
                        <label htmlFor="admin-login-email">Admin Email Address</label>
                        <div className="input-wrap">
                          <span className="input-icon"><Mail size={17} /></span>
                          <input
                            id="admin-login-email"
                            type="text"
                            className="input-control"
                            value={loginEmail}
                            onChange={(e) => { setLoginEmail(e.target.value); setLoginError(''); }}
                            placeholder="admin@campfound.edu"
                            autoComplete="username"
                            required
                          />
                        </div>
                      </div>

                      <SecretInput
                        id="admin-login-password"
                        label="Password"
                        value={loginPassword}
                        onChange={(e) => { setLoginPassword(e.target.value); setLoginError(''); }}
                        placeholder="Enter administrator password"
                        autoComplete="current-password"
                      />

                      <div className="form-row-between">
                        <label className="checkbox-label">
                          <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                          <span>Remember Me</span>
                        </label>
                        <Link to="/forgot-password" className="admin-link-btn">Forgot Password?</Link>
                      </div>

                      <button type="submit" className="admin-primary-btn" disabled={loginLoading}>
                        {loginLoading ? <><Loader2 size={18} className="spin" /><span>Signing in...</span></> : <><Lock size={16} /><span>Sign In as Admin</span><ArrowRight size={17} /></>}
                      </button>
                    </form>

                    <div className="admin-switch-note">
                      First time here?{' '}
                      <button type="button" className="admin-link-btn" onClick={() => handleModeSwitch('activate')}>
                        Create Admin Account
                      </button>
                    </div>
                  </>
                )}
              </motion.div>
            )}

            {/* ==================== ACTIVATE ADMIN ACCOUNT ==================== */}
            {mode === 'activate' && (
              <motion.div key={`adm-act-${actStep}`} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.22 }}>
                {/* Visual 3-Step Progress Indicator */}
                <div className="act-progress-row" aria-label="Activation progress">
                  {ACTIVATION_STEPS.map((label, i) => (
                    <div key={label} className={`act-step ${i === actStep ? 'active' : i < actStep ? 'done' : ''}`}>
                      <span className="act-step-dot">{i < actStep ? <Check size={12} /> : i + 1}</span>
                      <span className="act-step-label">{label}</span>
                    </div>
                  ))}
                </div>

                {/* STEP 1: Identity Verification */}
                {actStep === 0 && (
                  <>
                    <div className="admin-card-head">
                      <div className="admin-shield-circle">
                        <img src="/images/admin-shield.jpg" alt="3D security shield illustration" />
                      </div>
                      <h1>Admin Verification</h1>
                      <p className="admin-restricted-info">
                        Administrator registration is restricted. Enter the secret invitation code provided by the application publisher to continue.
                      </p>
                    </div>

                    <form className="form-stack" onSubmit={handleVerify} noValidate>
                      {cooldownSeconds > 0 && (
                        <div className="inline-alert error" role="alert" aria-live="polite">
                          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                          <span>
                            {cooldownReason === 'RATE_LIMITED'
                              ? 'Too many verification attempts.'
                              : 'Too many invalid attempts.'}{' '}
                            Please wait <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatCountdown(cooldownSeconds)}</strong> before trying again.
                          </span>
                        </div>
                      )}
                      {cooldownSeconds === 0 && actError && (
                        <div className="inline-alert error" role="alert">
                          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                          <span>{actError}</span>
                        </div>
                      )}

                      <div className="field">
                        <label htmlFor="inv-email">Admin Email Address</label>
                        <div className="input-wrap">
                          <span className="input-icon"><Mail size={17} /></span>
                          <input
                            id="inv-email"
                            type="email"
                            className="input-control"
                            value={invEmail}
                            onChange={(e) => { setInvEmail(e.target.value); if (cooldownSeconds === 0) setActError(''); }}
                            onBlur={() => checkCooldownStatus(invEmail)}
                            placeholder="authorized-admin@campus.edu"
                            autoComplete="email"
                            required
                          />
                        </div>
                      </div>

                      <SecretInput
                        id="inv-code"
                        label="Publisher Secret Code"
                        value={secretCode}
                        onChange={(e) => { setSecretCode(e.target.value); if (cooldownSeconds === 0) setActError(''); }}
                        placeholder="CAMP-XXXXXX-XXXXXX-XXXXXX-XXXXXX-XXXXXX"
                        icon={KeyRound}
                      />

                      <button type="submit" className="admin-primary-btn" disabled={actLoading || cooldownSeconds > 0}>
                        {actLoading ? (
                          <><Loader2 size={18} className="spin" /><span>Verifying...</span></>
                        ) : cooldownSeconds > 0 ? (
                          <><Lock size={16} /><span style={{ fontVariantNumeric: 'tabular-nums' }}>Verify Code ({formatCountdown(cooldownSeconds)})</span></>
                        ) : (
                          <><span>Verify Code</span><ArrowRight size={17} /></>
                        )}
                      </button>
                    </form>

                    <div className="admin-switch-note">
                      <button type="button" className="admin-link-btn" onClick={() => handleModeSwitch('signin')}>
                        <ArrowLeft size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        Back to Admin Login
                      </button>
                    </div>
                  </>
                )}

                {/* STEP 2: Password Creation */}
                {actStep === 1 && (
                  <>
                    <div className="admin-card-head">
                      <motion.div
                        className="admin-verified-badge"
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ type: 'spring', stiffness: 360, damping: 20 }}
                      >
                        <ShieldCheck size={32} />
                      </motion.div>
                      <h1 style={{ fontSize: 22 }}>Set Password</h1>
                      <p>Create your administrator profile and a strong passphrase (min 12 characters).</p>
                    </div>

                    <form className="form-stack" onSubmit={handleComplete} noValidate>
                      {actError && (
                        <div className="inline-alert error" role="alert">
                          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                          <span>{actError}</span>
                        </div>
                      )}

                      <div className="field">
                        <label htmlFor="adm-fullname">Administrator Full Name</label>
                        <div className="input-wrap">
                          <span className="input-icon"><User size={17} /></span>
                          <input
                            id="adm-fullname"
                            type="text"
                            className="input-control"
                            value={fullName}
                            onChange={(e) => { setFullName(e.target.value); setActError(''); }}
                            placeholder="Enter your full name"
                            required
                          />
                        </div>
                      </div>

                      <div className="field">
                        <label htmlFor="adm-verified-email">Admin Email (Read-only)</label>
                        <div className="input-wrap">
                          <span className="input-icon"><Mail size={17} /></span>
                          <input
                            id="adm-verified-email"
                            type="email"
                            className="input-control"
                            value={verifiedEmail}
                            readOnly
                            disabled
                          />
                        </div>
                      </div>

                      <SecretInput
                        id="adm-new-pwd"
                        label="New Password"
                        value={newPassword}
                        onChange={(e) => { setNewPassword(e.target.value); setActError(''); }}
                        placeholder="Enter strong password or passphrase"
                        autoComplete="new-password"
                      />

                      {newPassword.length > 0 && (
                        <div className="strength-meter" style={{ marginTop: -8 }}>
                          <div className="strength-bars">
                            {[1, 2, 3, 4].map((lvl) => (
                              <div key={lvl} className="strength-bar" style={{ background: strength.score >= lvl ? strength.color : undefined }} />
                            ))}
                          </div>
                          <div className="strength-meta">
                            <span>Strength</span>
                            <strong style={{ color: strength.color }}>{strength.label}</strong>
                          </div>
                        </div>
                      )}

                      <SecretInput
                        id="adm-confirm-pwd"
                        label="Confirm Password"
                        value={confirmPassword}
                        onChange={(e) => { setConfirmPassword(e.target.value); setActError(''); }}
                        placeholder="Re-enter password"
                        autoComplete="new-password"
                      />

                      <button type="submit" className="admin-primary-btn" disabled={actLoading}>
                        {actLoading ? <><Loader2 size={18} className="spin" /><span>Creating Account...</span></> : <><span>Create Admin Account</span><ArrowRight size={17} /></>}
                      </button>
                    </form>
                  </>
                )}

                {/* STEP 3: Account Activated */}
                {actStep === 2 && (
                  <div className="success-panel" style={{ padding: '24px 8px' }}>
                    <motion.div
                      className="admin-success-ring"
                      initial={{ scale: 0, rotate: -20 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                    >
                      <CheckCircle2 size={44} />
                    </motion.div>
                    <h1 style={{ fontSize: 24 }}>Administrator Account Activated</h1>
                    <p style={{ marginTop: 8, fontSize: 14.5, color: 'var(--adm-muted)', lineHeight: 1.55 }}>
                      Your administrator account has been created successfully.<br />
                      You can now sign in using your email and password.
                    </p>
                    <button type="button" className="admin-primary-btn" style={{ marginTop: 22 }} onClick={handleContinueToLogin}>
                      <span>Continue to Admin Login</span>
                      <ArrowRight size={17} />
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="admin-bottom-return">
            <Link to="/">
              <ArrowLeft size={13} /> Back to CampFound Login
            </Link>
          </div>
        </motion.section>
      </main>

      <footer className="admin-invite-footer">
        <Landmark size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
        Bannari Amman Institute of Technology · CampFound CD01
      </footer>
    </div>
  );
}
