import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { User, Hash, Mail, Phone, Building2, ArrowRight, ArrowLeft, Loader2, AlertCircle, CheckCircle2, GraduationCap, Briefcase } from 'lucide-react';
import AuthLayout from '../components/AuthLayout';
import PasswordField, { evaluatePasswordStrength } from '../components/PasswordField';
import { apiRequest } from '../api';

const DEPARTMENTS = [
  'Artificial Intelligence and Data Science',
  'Artificial Intelligence and Machine Learning',
  'Computer Science and Engineering',
  'Information Technology',
  'Electronics and Communication Engineering',
  'Electrical and Electronics Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Biotechnology',
  'Mathematics and Sciences',
  'Management Studies',
  'Other',
];
const YEARS = ['First Year', 'Second Year', 'Third Year', 'Fourth Year', 'Postgraduate', 'Other'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ID_RE = /^[A-Za-z0-9._/-]{3,32}$/;

export default function RegisterPage({ theme, onToggleTheme, addToast }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    userType: 'student', fullName: '', email: '', identifier: '', department: '', yearOfStudy: '', mobile: '', password: '', confirmPassword: '', termsAccepted: false,
  });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);
  const [doneUser, setDoneUser] = useState(null);
  const [allowedDomain, setAllowedDomain] = useState(null);

  useEffect(() => {
    apiRequest('/api/auth/config').then((c) => setAllowedDomain(c.allowedEmailDomain)).catch(() => {});
  }, []);

  const isStudent = form.userType === 'student';

  const validateField = (field, values) => {
    const v = String(values[field] ?? '').trim();
    const stu = values.userType === 'student';
    switch (field) {
      case 'fullName': return v.length < 2 ? 'Enter your full name.' : '';
      case 'identifier': return !ID_RE.test(v) ? `Enter a valid ${stu ? 'register number' : 'faculty ID'} (3–32 chars).` : '';
      case 'email':
        if (!EMAIL_RE.test(v)) return 'Enter a valid college email address.';
        if (allowedDomain) {
          const domains = allowedDomain.split(',').map((d) => d.trim().toLowerCase().replace(/^@/, ''));
          const host = v.split('@')[1]?.toLowerCase() || '';
          if (!domains.some((d) => host === d || host.endsWith(`.${d}`))) return `Use your college email (${allowedDomain}).`;
        }
        return '';
      case 'mobile': {
        const d = v.replace(/\D/g, '');
        return d.length < 10 || d.length > 15 ? 'Enter a valid 10–15 digit phone number.' : '';
      }
      case 'department': return !v ? 'Select your department.' : '';
      case 'yearOfStudy': return stu && !v ? 'Select your year of study.' : '';
      case 'password': {
        const { checks } = evaluatePasswordStrength(values.password);
        if (!checks.length) return 'Minimum 8 characters required.';
        if (!checks.upper || !checks.lower) return 'Include uppercase and lowercase letters.';
        if (!checks.number) return 'Include at least one number.';
        if (!checks.special) return 'Include at least one special character.';
        return '';
      }
      case 'confirmPassword': return values.confirmPassword !== values.password ? 'Passwords do not match.' : '';
      case 'termsAccepted': return !values.termsAccepted ? 'Please accept the Terms and Privacy Policy.' : '';
      default: return '';
    }
  };

  const update = (field, value) => {
    const next = { ...form, [field]: value };
    setForm(next);
    setServerError('');
    if (touched[field]) {
      setErrors((prev) => ({
        ...prev,
        [field]: validateField(field, next),
        ...(field === 'password' && touched.confirmPassword ? { confirmPassword: validateField('confirmPassword', next) } : {}),
      }));
    }
  };

  const touch = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: validateField(field, form) }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    const fields = ['fullName', 'email', 'identifier', 'department', ...(isStudent ? ['yearOfStudy'] : []), 'mobile', 'password', 'confirmPassword', 'termsAccepted'];
    const errs = {};
    const t = {};
    for (const f of fields) {
      t[f] = true;
      const m = validateField(f, form);
      if (m) errs[f] = m;
    }
    setTouched(t);
    setErrors(errs);
    if (Object.keys(errs).length) { setServerError(Object.values(errs)[0]); return; }

    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: { ...form, yearOfStudy: isStudent ? form.yearOfStudy : '' },
      });
      setDoneUser(data.user);
      addToast(data.message, 'success');
    } catch (err) {
      if (err.fieldErrors) setErrors((p) => ({ ...p, ...err.fieldErrors }));
      setServerError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout variant="student" theme={theme} onToggleTheme={onToggleTheme} wide>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28 }}>
        {doneUser ? (
          <div className="success-panel">
            <motion.div className="success-ring" initial={{ scale: 0 }} animate={{ scale: 1 }}><CheckCircle2 size={38} /></motion.div>
            <h2>Account Created</h2>
            <p style={{ marginTop: 6, color: 'var(--text-muted)' }}>Welcome to CampFound, {doneUser.fullName}.</p>
            <div className="success-summary">
              <div><strong>Role:</strong> {doneUser.role === 'faculty' ? 'Faculty' : 'Student'}</div>
              <div><strong>ID:</strong> {doneUser.identifier}</div>
              <div><strong>Email:</strong> {doneUser.email}</div>
            </div>
            <button type="button" className="btn btn-lime btn-block" onClick={() => navigate('/')}>
              Sign In to CampFound <ArrowRight size={17} />
            </button>
          </div>
        ) : (
          <>
            <div className="auth-kicker">Join our campus community</div>
            <h1 className="auth-heading">Create Account</h1>
            <p className="auth-sub" style={{ marginBottom: 16 }}>
              Register as a student or faculty member{allowedDomain ? ` (${allowedDomain})` : ''}.
            </p>

            <div className="user-type-toggle" role="radiogroup" aria-label="User Type">
              <button type="button" className={`type-pill-btn ${isStudent ? 'active' : ''}`} onClick={() => update('userType', 'student')}>
                <GraduationCap size={16} /> Student
              </button>
              <button type="button" className={`type-pill-btn ${!isStudent ? 'active' : ''}`} onClick={() => update('userType', 'faculty')}>
                <Briefcase size={16} /> Faculty
              </button>
            </div>

            <form className="form-stack" onSubmit={handleSubmit} noValidate>
              {serverError && <div className="inline-alert error" role="alert"><AlertCircle size={16} /> <span>{serverError}</span></div>}

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="r-name">Full Name</label>
                  <div className="input-wrap">
                    <span className="input-icon"><User size={16} /></span>
                    <input id="r-name" className={`input-control ${errors.fullName ? 'has-error' : ''}`} value={form.fullName} onChange={(e) => update('fullName', e.target.value)} onBlur={() => touch('fullName')} placeholder="Full name" required />
                  </div>
                  {errors.fullName && <span className="field-error"><AlertCircle size={12} /> {errors.fullName}</span>}
                </div>
                <div className="field">
                  <label htmlFor="r-id">{isStudent ? 'Register Number' : 'Faculty ID'}</label>
                  <div className="input-wrap">
                    <span className="input-icon"><Hash size={16} /></span>
                    <input id="r-id" className={`input-control ${errors.identifier ? 'has-error' : ''}`} value={form.identifier} onChange={(e) => update('identifier', e.target.value)} onBlur={() => touch('identifier')} placeholder={isStudent ? '7376221CS101' : 'FAC204'} required />
                  </div>
                  {errors.identifier && <span className="field-error"><AlertCircle size={12} /> {errors.identifier}</span>}
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="r-email">College Email</label>
                  <div className="input-wrap">
                    <span className="input-icon"><Mail size={16} /></span>
                    <input id="r-email" type="email" className={`input-control ${errors.email ? 'has-error' : ''}`} value={form.email} onChange={(e) => update('email', e.target.value)} onBlur={() => touch('email')} placeholder="name@bitsathy.ac.in" required />
                  </div>
                  {errors.email && <span className="field-error"><AlertCircle size={12} /> {errors.email}</span>}
                </div>
                <div className="field">
                  <label htmlFor="r-mobile">Phone Number</label>
                  <div className="input-wrap">
                    <span className="input-icon"><Phone size={16} /></span>
                    <input id="r-mobile" type="tel" className={`input-control ${errors.mobile ? 'has-error' : ''}`} value={form.mobile} onChange={(e) => update('mobile', e.target.value)} onBlur={() => touch('mobile')} placeholder="9876543210" required />
                  </div>
                  {errors.mobile && <span className="field-error"><AlertCircle size={12} /> {errors.mobile}</span>}
                </div>
              </div>

              <div className={isStudent ? 'form-grid-2' : ''}>
                <div className="field">
                  <label htmlFor="r-dept">Department</label>
                  <div className="input-wrap">
                    <span className="input-icon"><Building2 size={16} /></span>
                    <select id="r-dept" className={`input-control ${errors.department ? 'has-error' : ''}`} value={form.department} onChange={(e) => update('department', e.target.value)} onBlur={() => touch('department')} required>
                      <option value="">Select department</option>
                      {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  {errors.department && <span className="field-error"><AlertCircle size={12} /> {errors.department}</span>}
                </div>
                {isStudent && (
                  <div className="field">
                    <label htmlFor="r-year">Year of Study</label>
                    <select id="r-year" className={`input-control no-left-icon ${errors.yearOfStudy ? 'has-error' : ''}`} value={form.yearOfStudy} onChange={(e) => update('yearOfStudy', e.target.value)} onBlur={() => touch('yearOfStudy')} required>
                      <option value="">Select year</option>
                      {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                    {errors.yearOfStudy && <span className="field-error"><AlertCircle size={12} /> {errors.yearOfStudy}</span>}
                  </div>
                )}
              </div>

              <div className="form-grid-2">
                <PasswordField id="r-pwd" label="Password" value={form.password} onChange={(e) => update('password', e.target.value)} onBlur={() => touch('password')} showStrength autoComplete="new-password" error={errors.password} />
                <PasswordField id="r-cpwd" label="Confirm Password" value={form.confirmPassword} onChange={(e) => update('confirmPassword', e.target.value)} onBlur={() => touch('confirmPassword')} autoComplete="new-password" error={errors.confirmPassword} />
              </div>

              <label className="checkbox-label">
                <input type="checkbox" checked={form.termsAccepted} onChange={(e) => update('termsAccepted', e.target.checked)} />
                <span>I agree to the CampFound <strong>Terms of Use</strong> and <strong>Privacy Policy</strong>.</span>
              </label>
              {errors.termsAccepted && <span className="field-error"><AlertCircle size={12} /> {errors.termsAccepted}</span>}

              <button type="submit" className="btn btn-lime btn-block" style={{ minHeight: 48 }} disabled={loading}>
                {loading ? <><Loader2 size={18} className="spin" /> Creating...</> : <><span>Create {isStudent ? 'Student' : 'Faculty'} Account</span><ArrowRight size={17} /></>}
              </button>
            </form>

            <div className="auth-register-line">
              <Link to="/" className="text-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <ArrowLeft size={14} /> Already have an account? Sign In
              </Link>
            </div>
          </>
        )}
      </motion.div>
    </AuthLayout>
  );
}
