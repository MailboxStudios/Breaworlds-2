const LIVE_SERVER_ORIGIN =
  'https://ais-pre-5ii74it4uyumlwco4ilz67-1032899516452.europe-west2.run.app';
const CUSTOM_SERVER_STORAGE_KEY = 'breaworlds2_server_url_v1';

export type ServerProbeStatus =
  | 'online'
  | 'offline'
  | 'server_unreachable'
  | 'session_check';

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const paramServer = params.get('server')?.trim();
      if (paramServer && /^https?:\/\/.+/i.test(paramServer)) {
        const clean = paramServer.replace(/\/+$/, '');
        localStorage.setItem(CUSTOM_SERVER_STORAGE_KEY, clean);
        return clean;
      }
      const savedServer = localStorage.getItem(CUSTOM_SERVER_STORAGE_KEY)?.trim();
      if (savedServer && /^https?:\/\/.+/i.test(savedServer)) {
        return savedServer.replace(/\/+$/, '');
      }
    } catch {
      // ignore URL/storage access errors
    }
  }

  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }

  if (typeof window === 'undefined') {
    return '';
  }

  const host = window.location.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.aistudio.google.com')
  ) {
    return '';
  }

  return LIVE_SERVER_ORIGIN;
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalized}`;
}

export function getPublicAppUrl(): string {
  return LIVE_SERVER_ORIGIN;
}

export async function probeServerHealth(timeoutMs = 4500): Promise<ServerProbeStatus> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'offline';
  }
  const ctrl = new AbortController();
  const timer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => ctrl.abort(), timeoutMs)
      : setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const res = await fetch(apiUrl('/api/health'), {
      cache: 'no-store',
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });

    if (res.url && (res.url.includes('__cookie_check') || res.url.includes('accounts.google.com'))) {
      return 'session_check';
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return res.status === 404 ? 'server_unreachable' : 'session_check';
    }

    if (!res.ok) {
      return 'server_unreachable';
    }

    const data = await res.json().catch(() => null);
    if (data && data.status === 'online') {
      return 'online';
    }
    return 'server_unreachable';
  } catch {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return 'offline';
    }
    return 'server_unreachable';
  } finally {
    if (typeof window !== 'undefined') {
      window.clearTimeout(timer);
    } else {
      clearTimeout(timer);
    }
  }
}

export function isLikelyNetworkOrProxyError(err: unknown, response?: Response): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (response) {
    const ct = (response.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) return true;
    if (response.status === 404 || response.status >= 502) return true;
  }
  return false;
}
