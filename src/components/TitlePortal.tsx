import React, { useEffect, useRef, useState } from 'react';
import { BreaworldsLogo } from './BreaworldsLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { gameAudio } from '../game/audio';
import {
  apiUrl,
  isLikelyNetworkOrProxyError,
  probeServerHealth,
  ServerProbeStatus,
} from '../game/api';
import {
  loginLocalAccount,
  recoverLocalAccount,
  registerLocalAccount,
} from '../game/localSandbox';
import { PlayerProfile } from '../game/types';

type PortalTab = 'login' | 'register' | 'recover' | 'community';

interface TitlePortalProps {
  onStartGame: (player: PlayerProfile | null, token: string | null, startWorld?: string) => void;
  existingPlayer: PlayerProfile | null;
  existingToken: string | null;
}

import backdropUrl from '../assets/images/breaworlds_winter_backdrop_1796833436418.jpg';

const BACKDROP_URL = backdropUrl;

const TAB_COPY: Record<PortalTab, { title: string; body: string; status: string }> = {
  register: {
    title: 'Create Account',
    body: 'Start your Breaworlds 2 journey. Choose a name and email.',
    status: 'Create your Breaworlds 2 account.',
  },
  login: {
    title: 'Welcome Back',
    body: 'Log in with your name and password.',
    status: 'Log in to your Breaworlds 2 account.',
  },
  recover: {
    title: 'Account Recovery',
    body: 'Request account recovery using your registered email.',
    status: 'Recover your account securely.',
  },
  community: {
    title: 'Breaworlds Discord',
    body: 'Join the Breaworlds Discord community server at discord.gg/breaworlds.',
    status: 'Join the Breaworlds Discord server.',
  },
};

export const TitlePortal: React.FC<TitlePortalProps> = ({
  onStartGame,
  existingPlayer,
  existingToken,
}) => {
  const [activeTab, setActiveTab] = useState<PortalTab>(existingPlayer ? 'login' : 'register');
  const [bannerStatus, setBannerStatus] = useState('Welcome to the Breaworlds 2 account portal.');
  const [connStatus, setConnStatus] = useState<'checking' | ServerProbeStatus | 'authenticated'>(
    existingPlayer ? 'authenticated' : 'checking',
  );
  const [soundEnabled, setSoundEnabled] = useState(gameAudio.isEnabled());
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; type: 'error' | 'success' | 'info' } | null>(
    null,
  );

  // Form states
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [loginUsername, setLoginUsername] = useState(existingPlayer?.username || '');
  const [loginPassword, setLoginPassword] = useState('');
  const [recoverEmail, setRecoverEmail] = useState('');

  // Authenticated state inside portal
  const [authPlayer, setAuthPlayer] = useState<PlayerProfile | null>(existingPlayer);
  const [authToken, setAuthToken] = useState<string | null>(existingToken);
  const authPlayerRef = useRef<PlayerProfile | null>(existingPlayer);
  authPlayerRef.current = authPlayer;
  const authTokenRef = useRef<string | null>(existingToken);
  authTokenRef.current = authToken;
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const { isInstallable, isIOS, install } = usePWAInstall();

  useEffect(() => {
    setAuthPlayer(existingPlayer);
    setAuthToken(existingToken);
    if (!existingPlayer && !existingToken) {
      setConnStatus((prev) => (prev === 'authenticated' ? 'checking' : prev));
    }
  }, [existingPlayer, existingToken]);

  const applyProbeStatus = React.useCallback((status: ServerProbeStatus) => {
    if (status === 'online') {
      const hasOnlineToken = Boolean(
        authPlayerRef.current && authTokenRef.current && !authTokenRef.current.startsWith('local_'),
      );
      setConnStatus(hasOnlineToken ? 'authenticated' : 'online');
      setBannerStatus((prev) =>
        prev.includes('Connect Back') || prev.includes('unreachable') || prev.includes('Session verification')
          ? 'Welcome to the Breaworlds 2 account portal.'
          : prev,
      );
      return true;
    }
    setConnStatus(status);
    if (status === 'offline') {
      setBannerStatus('Oops... Please Connect Back to Your Internet to play very well.');
    } else if (status === 'session_check') {
      setBannerStatus('Session verification needed — click Refresh Session to connect online.');
    } else {
      setBannerStatus('Connecting to live multiplayer server — sandbox ready.');
    }
    return false;
  }, []);

  const checkConnection = React.useCallback(async () => {
    let status = await probeServerHealth(2200);
    if (status === 'server_unreachable' || status === 'session_check') {
      await new Promise((r) => setTimeout(r, 120));
      status = await probeServerHealth(2200);
    }
    return applyProbeStatus(status);
  }, [applyProbeStatus]);

  const handleRetryConnection = async () => {
    setRetrying(true);
    const [status] = await Promise.all([
      probeServerHealth(2200),
      new Promise((r) => setTimeout(r, 150)),
    ]);
    const ok = applyProbeStatus(status);
    setRetrying(false);
    if (ok) {
      setFeedback({ message: 'Connected! Live multiplayer is ready.', type: 'success' });
    } else if (status === 'session_check') {
      setFeedback({
        message: 'Browser session needs verification. Click Refresh Session to connect online.',
        type: 'info',
      });
    } else if (status === 'server_unreachable') {
      setFeedback({
        message:
          'Server is still waking up. Enter Sandbox now and it will auto-connect to multiplayer!',
        type: 'info',
      });
    } else {
      setFeedback({
        message: 'Oops... Please Connect Back to Your Internet to play online.',
        type: 'error',
      });
    }
  };

  useEffect(() => {
    void checkConnection();
    const handleOnline = () => {
      void checkConnection();
    };
    const handleOffline = () => {
      applyProbeStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [applyProbeStatus, checkConnection]);

  useEffect(() => {
    if (connStatus === 'online' || connStatus === 'authenticated' || connStatus === 'offline') {
      return;
    }
    const timer = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void checkConnection();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [checkConnection, connStatus]);

  // Enter key shortcut to launch game immediately when online
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Enter' &&
        connStatus !== 'offline' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'BUTTON'
      ) {
        onStartGame(authPlayer, authToken, 'WINTER');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authPlayer, authToken, connStatus, onStartGame]);

  const handleSelectTab = (tab: PortalTab) => {
    setActiveTab(tab);
    setBannerStatus(TAB_COPY[tab].status);
    setFeedback(null);
    setGeneratedToken(null);
  };

  useEffect(() => {
    setSoundEnabled(gameAudio.isEnabled());
    return gameAudio.subscribe(setSoundEnabled);
  }, []);

  const handleToggleSound = async () => {
    const res = await gameAudio.toggleSound();
    setSoundEnabled(res.enabled);
    setBannerStatus(res.statusText);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    let response: Response | undefined;
    try {
      response = await fetch(apiUrl('/api/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          username: regUsername.trim(),
          email: regEmail.trim(),
        }),
      });
      if (isLikelyNetworkOrProxyError(null, response)) {
        throw new Error('__SERVER_UNREACHABLE__');
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Account service error.');
      }
      setAuthPlayer(result.player);
      setAuthToken(result.accessToken);
      setGeneratedToken(result.generatedPassword || null);
      setConnStatus('authenticated');
      setFeedback({
        message: result.message || 'Registration completed! Click Play to enter Breaworlds 2.',
        type: 'success',
      });
      setBannerStatus(`Welcome, ${result.username}! Account ready.`);
    } catch (err) {
      const isNetworkIssue =
        (err instanceof Error && err.message === '__SERVER_UNREACHABLE__') ||
        isLikelyNetworkOrProxyError(err, response);

      if (!isNetworkIssue) {
        setFeedback({
          message: err instanceof Error ? err.message : 'Account service error.',
          type: 'error',
        });
      } else {
        const probe = await probeServerHealth(2500);
        if (probe === 'session_check') {
          applyProbeStatus('session_check');
          setFeedback({
            message: 'Browser session needs verification before signing in online. Click Refresh Session.',
            type: 'info',
          });
        } else {
          applyProbeStatus(probe === 'online' ? 'server_unreachable' : probe);
          const localRes = registerLocalAccount(regUsername, regEmail);
          if (localRes.ok) {
            setAuthPlayer(localRes.player);
            setAuthToken(localRes.accessToken);
            setGeneratedToken(localRes.generatedPassword);
            setConnStatus('authenticated');
            setFeedback({
              message: `${localRes.message} (Saved locally — online server is currently unreachable)`,
              type: 'success',
            });
            setBannerStatus(`Welcome, ${localRes.username}! Local sandbox account ready.`);
          } else {
            setFeedback({
              message: localRes.error,
              type: 'error',
            });
          }
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    let response: Response | undefined;
    try {
      response = await fetch(apiUrl('/api/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      if (isLikelyNetworkOrProxyError(null, response)) {
        throw new Error('__SERVER_UNREACHABLE__');
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Login failed.');
      }
      if (!result.accessToken) {
        throw new Error('The server did not return a login token.');
      }
      setAuthPlayer(result.player);
      setAuthToken(result.accessToken);
      setGeneratedToken(null);
      setConnStatus('authenticated');
      setLoginPassword('');
      setFeedback({
        message: `Welcome, ${result.username || 'player'}! Login successful.`,
        type: 'success',
      });
      setBannerStatus('Account authenticated.');
    } catch (err) {
      const isNetworkIssue =
        (err instanceof Error && err.message === '__SERVER_UNREACHABLE__') ||
        isLikelyNetworkOrProxyError(err, response);

      if (!isNetworkIssue) {
        setFeedback({
          message: err instanceof Error ? err.message : 'Login failed.',
          type: 'error',
        });
      } else {
        const probe = await probeServerHealth(2500);
        if (probe === 'session_check') {
          applyProbeStatus('session_check');
          setFeedback({
            message: 'Browser session needs verification before logging in online. Click Refresh Session.',
            type: 'info',
          });
        } else {
          applyProbeStatus(probe === 'online' ? 'server_unreachable' : probe);
          const localRes = loginLocalAccount(loginUsername, loginPassword);
          if (localRes.ok) {
            setAuthPlayer(localRes.player);
            setAuthToken(localRes.accessToken);
            setGeneratedToken(null);
            setConnStatus('authenticated');
            setLoginPassword('');
            setFeedback({
              message: `Welcome, ${localRes.username}! Signed in with your local account (online server unreachable).`,
              type: 'success',
            });
            setBannerStatus(`Welcome, ${localRes.username}! Local sandbox account ready.`);
          } else {
            setFeedback({
              message: localRes.error,
              type: 'error',
            });
          }
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    let response: Response | undefined;
    try {
      response = await fetch(apiUrl('/api/recover'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: recoverEmail.trim() }),
      });
      if (isLikelyNetworkOrProxyError(null, response)) {
        throw new Error('__SERVER_UNREACHABLE__');
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Recovery failed.');
      }
      setFeedback({
        message: result.message || 'If an account exists, recovery instructions will be sent.',
        type: 'success',
      });
      setBannerStatus('Recovery request processed.');
    } catch (err) {
      const isNetworkIssue =
        (err instanceof Error && err.message === '__SERVER_UNREACHABLE__') ||
        isLikelyNetworkOrProxyError(err, response);

      if (!isNetworkIssue) {
        setFeedback({
          message: err instanceof Error ? err.message : 'Recovery failed.',
          type: 'error',
        });
      } else {
        const localRes = recoverLocalAccount(recoverEmail);
        setFeedback({
          message: localRes.ok ? localRes.message : localRes.error,
          type: localRes.ok ? 'success' : 'error',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCommunity = async () => {
    const inviteUrl = 'https://discord.gg/breaworlds';
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setFeedback({ message: `Copied Discord invite (${inviteUrl}) to clipboard.`, type: 'info' });
    } catch {
      setFeedback({ message: `Discord server invite: ${inviteUrl}`, type: 'info' });
    }
  };

  const connLabel =
    connStatus === 'authenticated'
      ? authToken?.startsWith('local_')
        ? `Account service: online (local profile ${authPlayer?.username || 'Player'})`
        : `Account service: authenticated (${authPlayer?.username || 'Player'})`
      : connStatus === 'online'
      ? 'Account service: online'
      : connStatus === 'session_check'
      ? 'Account service: session refresh needed'
      : connStatus === 'server_unreachable'
      ? 'Account service: reconnecting to multiplayer...'
      : connStatus === 'offline'
      ? 'Account service: offline'
      : 'Account service: checking...';

  return (
    <div className="relative flex flex-col justify-between min-h-screen w-full overflow-x-hidden select-none">
      {/* Winter Key-Art Backdrop */}
      {!backdropFailed ? (
        <img
          src={BACKDROP_URL}
          alt="Breaworlds 2 Winter Landscape"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          className="fixed inset-0 w-full h-full object-cover z-0 pointer-events-none"
        />
      ) : (
        <div
          className="fixed inset-0 z-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 70% 25%, #2b3f66 0%, #1b2438 55%, #111521 100%)',
          }}
        />
      )}
      <div className="fixed inset-0 bg-gradient-to-b from-[#0b101d]/45 via-[#0d1322]/30 to-[#090c14]/70 z-0 pointer-events-none" />

      {/* Top Server Banner (copied from user's Google Site) */}
      <header className="relative z-10 w-full px-1 pt-1 sm:px-2 sm:pt-1.5">
        <div className="server-banner w-full max-w-[1440px] mx-auto min-h-20 sm:h-24 flex flex-col justify-between px-3.5 py-2">
          <div className="flex items-center justify-between text-xs text-slate-400/80">
            <span className="hidden sm:inline tracking-wide">SECOND EDITION</span>
            <div className="ml-auto flex flex-col items-end">
              <span className="font-mono text-[11px] text-emerald-300/85">ACCOUNT SERVICE</span>
              <button
                type="button"
                onClick={handleToggleSound}
                aria-pressed={soundEnabled}
                className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-[3px] bg-[#1a2230] border border-[#485468] text-[#f3e6b3] text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#222d3f] transition-colors"
              >
                <span aria-hidden="true">{soundEnabled ? '🔊' : '🔇'}</span>
                <span>{soundEnabled ? 'SOUND: ON' : 'SOUND: OFF'}</span>
              </button>
              <span className="music-credit">Made By Feat</span>
            </div>
          </div>
          <p className="text-[#f3e6b3] text-sm sm:text-[17px] font-medium tracking-wide pixel-shadow truncate">
            {bannerStatus}
          </p>
        </div>
      </header>

      {/* Main Centered Logo + 2-Column Portal */}
      <main className="relative z-10 w-full max-w-[1060px] mx-auto px-4 my-auto py-4 flex flex-col items-center">
        <div className="w-full flex justify-center md:justify-end mb-2.5 md:pr-4">
          <BreaworldsLogo className="w-[270px] sm:w-[330px] h-auto drop-shadow-[0_4px_6px_rgba(0,0,0,0.55)]" />
        </div>

        <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-5 items-end">
          {/* Left Column: Account Tabs & Forms */}
          <section className="w-full flex flex-col">
            <div className="flex items-end space-x-1.5 pl-0.5" role="tablist" aria-label="Account tabs">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'login'}
                onClick={() => handleSelectTab('login')}
                className={`game-tab px-3.5 py-1.5 text-lg sm:text-[21px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'login' ? 'active' : ''
                }`}
              >
                Login
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'register'}
                onClick={() => handleSelectTab('register')}
                className={`game-tab px-3.5 py-1.5 text-lg sm:text-[21px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'register' ? 'active' : ''
                }`}
              >
                Register
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'recover'}
                onClick={() => handleSelectTab('recover')}
                className={`game-tab px-3.5 py-1.5 text-lg sm:text-[21px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'recover' ? 'active' : ''
                }`}
              >
                Recover
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'community'}
                onClick={() => handleSelectTab('community')}
                aria-label="Community"
                className={`game-tab px-2.5 py-1.5 text-lg cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'community' ? 'active' : ''
                }`}
              >
                ✦
              </button>
            </div>

            <div className="game-panel relative z-20 p-4 sm:p-5 min-h-[268px] flex flex-col justify-between">
              {activeTab === 'register' && (
                <form onSubmit={handleRegister} className="tab-animate space-y-3.5">
                  <input
                    required
                    minLength={3}
                    maxLength={20}
                    pattern="[A-Za-z0-9_]+"
                    autoComplete="username"
                    placeholder="Name"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    className="game-input w-full h-14 px-4 text-xl sm:text-2xl font-semibold rounded-[3px]"
                  />
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    placeholder="Email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="game-input w-full h-14 px-4 text-xl sm:text-2xl font-semibold rounded-[3px]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="game-btn w-full h-14 text-2xl sm:text-[26px] font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
                  >
                    {busy ? 'Please wait...' : 'Register'}
                  </button>
                </form>
              )}

              {activeTab === 'login' && (
                <form onSubmit={handleLogin} className="tab-animate space-y-3.5">
                  <input
                    required
                    minLength={3}
                    maxLength={20}
                    autoComplete="username"
                    placeholder="Name"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    className="game-input w-full h-14 px-4 text-xl sm:text-2xl font-semibold rounded-[3px]"
                  />
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    placeholder="Password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="game-input w-full h-14 px-4 text-xl sm:text-2xl font-semibold rounded-[3px]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="game-btn w-full h-14 text-2xl sm:text-[26px] font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
                  >
                    {busy ? 'Please wait...' : 'Login'}
                  </button>
                </form>
              )}

              {activeTab === 'recover' && (
                <form onSubmit={handleRecover} className="tab-animate space-y-3.5">
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    placeholder="Registered Email"
                    value={recoverEmail}
                    onChange={(e) => setRecoverEmail(e.target.value)}
                    className="game-input w-full h-14 px-4 text-xl sm:text-2xl font-semibold rounded-[3px]"
                  />
                  <div className="h-14 flex items-center px-3 bg-[#14151a]/75 border border-[#282a34] rounded-[3px] text-sm text-gray-300">
                    A secure recovery reset will be prepared if the account exists.
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="game-btn w-full h-14 text-xl sm:text-2xl font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
                  >
                    {busy ? 'Please wait...' : 'Recover Account'}
                  </button>
                </form>
              )}

              {activeTab === 'community' && (
                <div className="tab-animate space-y-3.5">
                  <div className="p-3.5 bg-[#14151a] border-2 border-[#252834] rounded-[3px] space-y-1.5">
                    <div className="text-lg font-bold text-indigo-300">
                      Breaworlds Discord Server
                    </div>
                    <p className="text-sm text-gray-300">
                      Join the community Discord server at{' '}
                      <span className="text-indigo-200 font-semibold">discord.gg/breaworlds</span>.
                    </p>
                  </div>
                  <a
                    href="https://discord.gg/breaworlds"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="game-btn w-full h-14 text-xl sm:text-2xl font-bold rounded-[3px] flex items-center justify-center whitespace-nowrap"
                  >
                    Open Discord Server
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyCommunity}
                    className="game-btn w-full h-11 text-base font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
                  >
                    Copy Invite Link
                  </button>
                </div>
              )}

              {feedback && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`mt-3 p-2.5 border rounded-[3px] text-sm font-medium space-y-2 ${
                    feedback.type === 'error'
                      ? 'bg-[#450a0a]/85 border-[#ef4444]/60 text-[#fecaca]'
                      : feedback.type === 'success'
                      ? 'bg-[#052e16]/85 border-[#10b981]/60 text-[#a7f3d0]'
                      : 'bg-[#082f49]/85 border-[#38bdf8]/60 text-[#bae6fd]'
                  }`}
                >
                  <div>{feedback.message}</div>
                  {generatedToken && feedback.type === 'success' && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-black/35 border border-emerald-500/40 rounded-[3px]">
                      <code className="font-mono text-xs text-amber-200 select-all">
                        {generatedToken}
                      </code>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(generatedToken);
                            setBannerStatus('Password token copied! Keep it safe to log in later.');
                          } catch {
                            setBannerStatus(`Password token: ${generatedToken}`);
                          }
                        }}
                        className="game-btn px-2.5 py-1 rounded-[3px] text-xs font-bold cursor-pointer shrink-0"
                      >
                        Copy Token
                      </button>
                    </div>
                  )}
                  {connStatus === 'session_check' && (
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="game-btn px-3 py-1.5 rounded-[3px] text-xs font-bold cursor-pointer"
                    >
                      Refresh Session
                    </button>
                  )}
                  {(connStatus === 'offline' || connStatus === 'server_unreachable') && (
                    <button
                      type="button"
                      disabled={retrying}
                      onClick={handleRetryConnection}
                      className="game-btn px-3 py-1.5 rounded-[3px] text-xs font-bold cursor-pointer"
                    >
                      {retrying ? 'Retrying...' : 'Retry Online'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Right Column: Info & World Entry Panel */}
          <aside className="game-panel p-5 sm:p-6 min-h-[268px] flex flex-col justify-between gap-4">
            <div key={activeTab} className="tab-animate space-y-2.5 min-w-0">
              <h1 className="text-3xl sm:text-[38px] font-bold tracking-tight leading-tight text-balance">
                {TAB_COPY[activeTab].title}
              </h1>
              <p className="text-[15px] sm:text-[17px] font-medium text-gray-100 leading-snug">
                {TAB_COPY[activeTab].body}
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <p className="text-[#f3df8a] text-[15px] sm:text-[16px] font-semibold">
                  Welcome to Breaworlds 2 — Second Edition!
                </p>
                <p
                  className={`text-[14px] font-bold ${
                    connStatus === 'authenticated'
                      ? 'text-emerald-400'
                      : connStatus === 'offline'
                      ? 'text-rose-400'
                      : connStatus === 'server_unreachable' || connStatus === 'session_check'
                      ? 'text-amber-300'
                      : 'text-[#facc15]'
                  }`}
                >
                  {connLabel}
                </p>
              </div>

              {connStatus === 'offline' || connStatus === 'server_unreachable' || connStatus === 'session_check' ? (
                <div className="p-3.5 bg-[#2a1215]/90 border border-[#ef4444]/60 rounded-[3px] space-y-2.5">
                  <p className="text-sm font-semibold text-[#fecaca]">
                    {connStatus === 'session_check'
                      ? 'Your browser needs a quick page refresh to verify your online session.'
                      : connStatus === 'server_unreachable'
                      ? 'Connecting to live multiplayer server — jump into Sandbox now and it will auto-sync online!'
                      : 'Oops... Please Connect Back to Your Internet to play online, or start Sandbox (auto-syncs when online)!'}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => onStartGame(authPlayer, authToken, 'SANDBOX')}
                      className="flex-1 h-11 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 text-white text-sm font-bold cursor-pointer"
                    >
                      {authPlayer ? `Play Sandbox (${authPlayer.username})` : 'Play Sandbox (Multiplayer)'}
                    </button>
                    {connStatus === 'session_check' ? (
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="h-11 px-4 rounded-[3px] game-btn text-sm font-bold cursor-pointer"
                      >
                        Refresh Session
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={retrying}
                        onClick={handleRetryConnection}
                        className="h-11 px-4 rounded-[3px] game-btn text-sm font-bold cursor-pointer disabled:opacity-60"
                      >
                        {retrying ? 'Connecting...' : 'Retry Online'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => onStartGame(authPlayer, authToken, 'WINTER')}
                    className="flex-1 h-12 px-4 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 text-white text-lg font-bold shadow-[inset_0_1px_rgba(255,255,255,0.22)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {authPlayer ? `Play as ${authPlayer.username}` : 'Play as Guest'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartGame(authPlayer, authToken, 'SANDBOX')}
                    className="h-12 px-3.5 rounded-[3px] game-btn text-sm sm:text-base font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Sandbox
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartGame(authPlayer, authToken, 'START')}
                    className="h-12 px-3.5 rounded-[3px] game-btn text-sm sm:text-base font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    START
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-2 pt-0.5 min-w-0">
                <p className="text-xs text-slate-300/90 font-sans">
                  WASD / Arrows / Touch Move · Space Jump · Tap / Click Act
                </p>
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <a
                    href={apiUrl('/api/download/exe')}
                    download="Breaworlds 2.exe"
                    onClick={() => setBannerStatus('Downloading Breaworlds 2.exe for PC (Windows)...')}
                    className="game-btn px-2.5 py-1 rounded-[3px] text-xs font-bold whitespace-nowrap inline-flex items-center"
                  >
                    Download PC (.exe)
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const r = await fetch(apiUrl('/api/download/status'), { cache: 'no-store' });
                        const d = await r.json().catch(() => ({}));
                        if (d?.apkAvailable) {
                          setBannerStatus('Downloading Breaworlds 2.apk for Android...');
                          const link = document.createElement('a');
                          link.href = apiUrl('/api/download/apk');
                          link.download = 'Breaworlds 2.apk';
                          document.body.appendChild(link);
                          link.click();
                          link.remove();
                          return;
                        }
                      } catch {
                        // handled below
                      }
                      if (isInstallable) {
                        const installed = await install();
                        if (installed) {
                          setBannerStatus('Breaworlds 2 installed on your device!');
                          return;
                        }
                      }
                      setBannerStatus('Android app install ready.');
                      setFeedback({
                        message: isIOS
                          ? 'On mobile browser, tap Share -> Add to Home Screen to install Breaworlds 2.'
                          : 'Tap your browser menu -> "Install app / Add to Home screen" to install Breaworlds 2 on Android.',
                        type: 'info',
                      });
                    }}
                    className="game-btn px-2.5 py-1 rounded-[3px] text-xs font-bold whitespace-nowrap cursor-pointer inline-flex items-center"
                  >
                    Download Android (.apk)
                  </button>
                  <PWAInstallButton />
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Bottom Studio Credits (copied from user's Google Site) */}
      <footer className="relative z-10 w-full px-3 sm:px-5 py-2.5 flex flex-col sm:flex-row items-center sm:items-end justify-between gap-1.5 text-xs sm:text-[15px] font-semibold text-white pixel-shadow">
        <div className="text-center sm:text-left leading-snug">
          <div>All rights reserved ® Bitdawn Studios</div>
          <div>Helped with © Mailbox Studios</div>
        </div>
        <div>Version 1.0.0 Beta</div>
      </footer>
    </div>
  );
};
