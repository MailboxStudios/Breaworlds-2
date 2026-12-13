const LIVE_SERVER_ORIGIN =
  'https://ais-pre-5ii74it4uyumlwco4ilz67-1032899516452.europe-west2.run.app';

export function getApiBaseUrl(): string {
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
