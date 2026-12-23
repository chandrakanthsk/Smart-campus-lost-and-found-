import React from 'react';

export default function RelayLogo({ size = 38, inverse = false, adminTone = false }) {
  return (
    <span className={`cf-brand ${inverse ? 'inverse' : ''} ${adminTone ? 'admin-tone' : ''}`}>
      <span className="cf-brand-mark" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect
            x="2"
            y="2"
            width="60"
            height="60"
            rx="16"
            fill={adminTone ? '#25282D' : inverse ? '#C9F56A' : '#123C35'}
          />
          <path
            d="M32 13C23.16 13 16 20.16 16 29C16 39.6 29.2 48.7 31.1 50C31.64 50.36 32.36 50.36 32.9 50C34.8 48.7 48 39.6 48 29C48 20.16 40.84 13 32 13Z"
            fill={adminTone ? '#BDB4FE' : inverse ? '#123C35' : '#C9F56A'}
          />
          <circle
            cx="30.5"
            cy="27.5"
            r="7.5"
            fill={adminTone ? '#25282D' : inverse ? '#C9F56A' : '#123C35'}
          />
          <path
            d="M36 33.2L41 38.2"
            stroke={adminTone ? '#25282D' : inverse ? '#C9F56A' : '#123C35'}
            strokeWidth="3.8"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="cf-brand-word" style={{ fontSize: Math.round(size * 0.54) }}>
        Camp<em>Found</em>
      </span>
    </span>
  );
}
