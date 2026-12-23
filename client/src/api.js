let cachedCsrfToken = null;

function readCookie(name) {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

export function setCsrfToken(token) {
  if (token) cachedCsrfToken = token;
}

export async function ensureCsrfToken() {
  if (cachedCsrfToken) return cachedCsrfToken;
  const cookieToken = readCookie('relay_csrf');
  if (cookieToken) {
    cachedCsrfToken = cookieToken;
    return cookieToken;
  }
  try {
    const res = await fetch('/api/auth/csrf', { credentials: 'include' });
    if (!res.ok) throw new Error('Unable to initialize security session.');
    const data = await res.json();
    cachedCsrfToken = data.csrfToken;
    return cachedCsrfToken;
  } catch {
    const err = new Error('Cannot reach the CampFound server right now. Please ensure the backend service is running and try again.');
    err.code = 'NETWORK_ERROR';
    throw err;
  }
}

export async function apiRequest(path, options = {}, retried = false) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };

  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = cachedCsrfToken || readCookie('relay_csrf') || (await ensureCsrfToken());
    if (token) headers['X-CSRF-Token'] = token;
  }

  let response;
  try {
    response = await fetch(path, {
      ...options,
      method,
      headers,
      credentials: 'include',
      body:
        options.body && typeof options.body !== 'string' && !(options.body instanceof FormData)
          ? JSON.stringify(options.body)
          : options.body,
    });
  } catch {
    const networkErr = new Error('Connection lost. Please check your network or verify the CampFound server is online, then retry.');
    networkErr.code = 'NETWORK_ERROR';
    throw networkErr;
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  }

  if (data?.csrfToken) setCsrfToken(data.csrfToken);

  if (response.status === 403 && data?.code === 'CSRF_INVALID' && !retried) {
    cachedCsrfToken = null;
    await ensureCsrfToken();
    return apiRequest(path, options, true);
  }

  if (!response.ok) {
    const fallback =
      response.status === 401
        ? 'Your session has expired. Please sign in again.'
        : response.status >= 500
          ? 'CampFound encountered a temporary server issue. Please try again in a moment.'
          : 'We could not complete that request. Please review your details and try again.';
    const error = new Error(data?.error || fallback);
    error.status = response.status;
    error.code = data?.code;
    error.field = data?.field;
    error.fieldErrors = data?.fieldErrors || {};
    const headerRetryAfter = Number(response.headers.get('retry-after'));
    if (Number.isFinite(data?.retryAfterSeconds) && data.retryAfterSeconds > 0) {
      error.retryAfterSeconds = Math.ceil(data.retryAfterSeconds);
    } else if (Number.isFinite(headerRetryAfter) && headerRetryAfter > 0) {
      error.retryAfterSeconds = Math.ceil(headerRetryAfter);
    }
    if (data?.cooldownUntil) {
      error.cooldownUntil = data.cooldownUntil;
    }
    throw error;
  }

  return data;
}
