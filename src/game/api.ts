const LIVE_SERVER_ORIGIN =
  'https://ais-pre-5ii74it4uyumlwco4ilz67-1032899516452.europe-west2.run.app';
const CUSTOM_SERVER_STORAGE_KEY = 'breaworlds2_server_url_v1';

export type ServerProbeStatus =
  | 'online'
  | 'offline'
  | 'server_unreachable'
  | 'session_check';

function isSameOriginHost(host: string): boolean {
  const lower = host.toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === 'breaworlds.ai.studio' ||
    lower.endsWith('.ai.studio') ||
    lower.endsWith('.run.app') ||
    lower.endsWith('.aistudio.google.com')
  );
}

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const paramServer = params.get('server')?.trim();
      if (paramServer === 'reset' || paramServer === 'local') {
        localStorage.removeItem(CUSTOM_SERVER_STORAGE_KEY);
      } else if (paramServer && /^https?:\/\/.+/i.test(paramServer)) {
        const clean = paramServer.replace(/\/+$/, '');
        localStorage.setItem(CUSTOM_SERVER_STORAGE_KEY, clean);
        return clean;
      }
      const savedServer = localStorage.getItem(CUSTOM_SERVER_STORAGE_KEY)?.trim();
      if (savedServer && /^https?:\/\/.+/i.test(savedServer)) {
        const cleanSaved = savedServer.replace(/\/+$/, '');
        if (cleanSaved === window.location.origin.replace(/\/+$/, '')) {
          localStorage.removeItem(CUSTOM_SERVER_STORAGE_KEY);
        } else {
          return cleanSaved;
        }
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

  if (isSameOriginHost(window.location.hostname)) {
    return '';
  }

  return LIVE_SERVER_ORIGIN;
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalized}`;
}

export function wsUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  if (base) {
    return `${base.replace(/^http/i, 'ws')}${normalized}`;
  }
  if (typeof window === 'undefined') {
    return `ws://localhost:3000${normalized}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${normalized}`;
}

export function getPublicAppUrl(): string {
  if (typeof window !== 'undefined' && isSameOriginHost(window.location.hostname)) {
    return window.location.origin;
  }
  return LIVE_SERVER_ORIGIN;
}

async function probeEndpoint(url: string, timeoutMs: number): Promise<ServerProbeStatus> {
  const ctrl = new AbortController();
  const timer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => ctrl.abort(), timeoutMs)
      : setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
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

export async function probeServerHealth(timeoutMs = 2200): Promise<ServerProbeStatus> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'offline';
  }
  const primaryUrl = apiUrl('/api/ping');
  const status = await probeEndpoint(primaryUrl, timeoutMs);
  if (status === 'online') return 'online';

  // Auto-recover if a stale saved custom server URL failed while same-origin /api/ping works
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(CUSTOM_SERVER_STORAGE_KEY);
      if (saved && primaryUrl !== '/api/ping') {
        const sameOriginStatus = await probeEndpoint('/api/ping', Math.min(1800, timeoutMs));
        if (sameOriginStatus === 'online') {
          localStorage.removeItem(CUSTOM_SERVER_STORAGE_KEY);
          return 'online';
        }
      }
    } catch {
      // ignore
    }
  }
  return status;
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
