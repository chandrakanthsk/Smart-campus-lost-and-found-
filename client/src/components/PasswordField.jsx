import React, { useState } from 'react';
import { Lock, Eye, EyeOff, AlertCircle, Check } from 'lucide-react';

export function evaluatePasswordStrength(password = '') {
  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };

  let score = 0;
  if (checks.length) score += 1;
  if (checks.upper && checks.lower) score += 1;
  if (checks.number) score += 1;
  if (checks.special) score += 1;

  const meta = [
    { label: 'Very Weak', color: '#DC2626' },
    { label: 'Weak', color: '#EA580C' },
    { label: 'Fair', color: '#D97706' },
    { label: 'Good', color: '#0D9488' },
    { label: 'Strong', color: '#16A34A' },
  ][score];

  return { score, checks, label: meta.label, color: meta.color };
}

export default function PasswordField({
  id,
  label,
  value,
  onChange,
  onBlur,
  placeholder = 'Enter your password',
  error,
  autoComplete = 'current-password',
  showStrength = false,
  required = true,
}) {
  const [visible, setVisible] = useState(false);
  const strength = showStrength ? evaluatePasswordStrength(value) : null;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <span className="input-icon">
          <Lock size={17} />
        </span>
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          className={`input-control has-right-btn ${error ? 'has-error' : ''}`}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          aria-invalid={Boolean(error)}
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          title={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>

      {showStrength && value.length > 0 && (
        <div className="strength-meter" aria-live="polite">
          <div className="strength-bars">
            {[1, 2, 3, 4].map((level) => (
              <div
                key={level}
                className="strength-bar"
                style={{
                  background: strength.score >= level ? strength.color : undefined,
                }}
              />
            ))}
          </div>
          <div className="strength-meta">
            <span>Password strength</span>
            <strong style={{ color: strength.color }}>{strength.label}</strong>
          </div>
          <div className="strength-criteria">
            <span className={strength.checks.length ? 'met' : ''}>
              {strength.checks.length && <Check size={11} />} 8+ chars
            </span>
            <span className={strength.checks.upper && strength.checks.lower ? 'met' : ''}>
              {strength.checks.upper && strength.checks.lower && <Check size={11} />} A-Z &amp; a-z
            </span>
            <span className={strength.checks.number ? 'met' : ''}>
              {strength.checks.number && <Check size={11} />} Number
            </span>
            <span className={strength.checks.special ? 'met' : ''}>
              {strength.checks.special && <Check size={11} />} Symbol
            </span>
          </div>
        </div>
      )}

      {error && (
        <span className="field-error" role="alert">
          <AlertCircle size={13} />
          {error}
        </span>
      )}
    </div>
  );
}
