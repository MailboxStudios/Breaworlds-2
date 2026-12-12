import { existsSync } from 'fs';
import { join } from 'path';
import { spawn } from 'child_process';

const LIVE_URL = 'https://ais-pre-5ii74it4uyumlwco4ilz67-1032899516452.europe-west2.run.app';
const LOCAL_URL = 'http://127.0.0.1:3000';

async function resolveGameUrl(): Promise<string> {
  try {
    if (existsSync(join(process.cwd(), 'server.ts'))) {
      const res = await fetch(`${LOCAL_URL}/api/health`, {
        signal: AbortSignal.timeout(350),
      });
      if (res.ok) return LOCAL_URL;
    }
  } catch {
    // Fall back to live URL
  }
  return LIVE_URL;
}

function findBrowserExecutable(): string | null {
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const localApp = process.env.LocalAppData || '';

  const candidates = [
    join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    localApp ? join(localApp, 'Microsoft', 'Edge', 'Application', 'msedge.exe') : '',
    join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    localApp ? join(localApp, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
    join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    join(pf86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    localApp ? join(localApp, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe') : '',
  ].filter(Boolean);

  for (const exe of candidates) {
    if (existsSync(exe)) return exe;
  }
  return null;
}

async function main() {
  const targetUrl = await resolveGameUrl();
  const browser = findBrowserExecutable();

  if (browser) {
    try {
      const child = spawn(browser, [`--app=${targetUrl}`, '--window-size=1280,760'], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      return;
    } catch {
      // Fallback below
    }
  }

  try {
    const child = spawn('cmd.exe', ['/c', 'start', '', targetUrl], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
  } catch {
    // Ignore
  }
}

main();
