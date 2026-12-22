import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TitlePortal } from './components/TitlePortal';
import { ClientWorldDelta, GameCanvas } from './components/GameCanvas';
import {
  BackpackModal,
  ClanModal,
  ItemActionModal,
  PauseModal,
  QuestsModal,
  ShopModal,
  SpliceModal,
  TradeModal,
  WorldModal,
  WrenchModal,
} from './components/GameModals';
import { ChatOverlay } from './components/ChatOverlay';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SkinColorModal } from './components/SkinColorModal';
import { ItemIcon } from './components/ItemIcon';
import { ITEMS, SHOP_PRODUCTS, SPLICING_RECIPES } from './game/items';
import { gameAudio } from './game/audio';
import { apiUrl, probeServerHealth, wsUrl } from './game/api';
import { DEFAULT_SKIN_COLOR, normalizeSkinColor } from './game/skinColors';
import {
  ALL_QUESTS_BONUS_REWARD,
  DAILY_LOGIN_REWARDS,
  generateDailyQuestsForDate,
  getNextLoginDayNumber,
  getUtcDateKey,
  hasClaimableDailyRewards,
  normalizePlayerDailyState,
  QuestTaskKind,
} from './game/quests';
import {
  getOrCreateLocalWorld,
  listLocalWorlds,
  saveLocalWorld,
  syncLocalAccountProfile,
} from './game/localSandbox';
import {
  ChatMessage,
  ClanData,
  ClanSummary,
  GamePhase,
  isCreatorMod,
  OverheadBubble,
  PlayerProfile,
  RemotePlayerState,
  TradeSessionState,
  VendingCurrency,
  WorldData,
  WorldDeltaPayload,
  WorldSummary,
  WrenchTarget,
} from './game/types';

const GUEST_STORAGE_KEY = 'breaworlds2_guest_profile_v1';
const AUTH_STORAGE_KEY = 'breaworlds2_auth_session_v1';

function generateGuestUsername(): string {
  return `Guest_${1000 + Math.floor(Math.random() * 9000)}`;
}

function createGuestProfile(): PlayerProfile {
  return {
    username: generateGuestUsername(),
    email: '',
    gems: 200,
    inventory: {
      fist: 1,
      dirt_block: 24,
      snow_block: 12,
      wood_block: 8,
      dirt_seed: 6,
      snow_seed: 4,
      rock_seed: 3,
      small_lock: 1,
    },
    wearables: {
      hat: null,
      wings: null,
      tool: null,
    },
    skinColor: DEFAULT_SKIN_COLOR,
    discoveredSplices: [],
    createdAt: new Date().toISOString(),
  };
}

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [activeModal, setActiveModal] = useState<
    'none' | 'worlds' | 'shop' | 'recipes' | 'bag' | 'clan' | 'skin' | 'quests'
  >('none');
  const [wrenchTarget, setWrenchTarget] = useState<WrenchTarget | null>(null);
  const [activeTrade, setActiveTrade] = useState<TradeSessionState | null>(null);
  const [incomingTradeInvite, setIncomingTradeInvite] = useState<{
    tradeId: string;
    from: string;
    expiresAt: number;
  } | null>(null);
  const [incomingFriendInvite, setIncomingFriendInvite] = useState<{
    from: string;
    expiresAt: number;
  } | null>(null);
  const [itemAction, setItemAction] = useState<{ mode: 'drop' | 'trash'; itemId: string } | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return typeof parsed.token === 'string' ? parsed.token : null;
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });

  const [player, setPlayer] = useState<PlayerProfile>(() => {
    try {
      const savedAuth = localStorage.getItem(AUTH_STORAGE_KEY);
      if (savedAuth) {
        const parsed = JSON.parse(savedAuth);
        if (parsed.player) return parsed.player;
      }
      const savedGuest = localStorage.getItem(GUEST_STORAGE_KEY);
      if (savedGuest) {
        const guest = JSON.parse(savedGuest) as PlayerProfile;
        if (guest && guest.username === 'GuestBuilder') {
          guest.username = generateGuestUsername();
          localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(guest));
        }
        return guest;
      }
    } catch {
      // ignore storage errors
    }
    const fresh = createGuestProfile();
    try {
      localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
    return fresh;
  });

  const [world, setWorld] = useState<WorldData | null>(null);
  const [worldList, setWorldList] = useState<WorldSummary[]>([]);
  const [remotePlayers, setRemotePlayers] = useState<RemotePlayerState[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [clanChatMessages, setClanChatMessages] = useState<ChatMessage[]>([]);
  const [myClan, setMyClan] = useState<ClanData | null>(null);
  const [allClans, setAllClans] = useState<ClanSummary[]>([]);
  const [chatChannel, setChatChannel] = useState<'world' | 'clan'>('world');
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);
  const [lastWhisperSender, setLastWhisperSender] = useState<string | null>(null);
  const [chatBubbles, setChatBubbles] = useState<Record<string, OverheadBubble>>({});
  const [superBanner, setSuperBanner] = useState<{ sender: string; text: string; world?: string; until: number } | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string>('fist');
  const [hp, setHp] = useState<number>(3);
  const [respawnCounter, setRespawnCounter] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(gameAudio.isEnabled());
  const [showRadar, setShowRadar] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [fps, setFps] = useState<number>(60);

  useEffect(() => {
    setSoundEnabled(gameAudio.isEnabled());
    return gameAudio.subscribe(setSoundEnabled);
  }, []);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [offlineSandbox, setOfflineSandbox] = useState<boolean>(false);
  const [retryingOnline, setRetryingOnline] = useState<boolean>(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'warn' | 'good' } | null>(null);

  const playerPosRef = useRef<{ x: number; y: number; facing: 1 | -1 }>({ x: 300, y: 500, facing: 1 });
  const playerSnapshotRef = useRef<PlayerProfile>(player);
  playerSnapshotRef.current = player;
  const activeWorldNameRef = useRef<string | null>(null);
  activeWorldNameRef.current = world?.name || null;
  const authTokenRef = useRef<string | null>(authToken);
  authTokenRef.current = authToken;
  const wsRef = useRef<WebSocket | null>(null);
  const clientIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `bw_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`,
  );
  const missedHeartbeatsRef = useRef<number>(0);
  const lastNetworkOkAtRef = useRef<number>(Date.now());
  const sandboxUpgradeInFlightRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);
  const worldSaveTimerRef = useRef<number | null>(null);
  const pendingWorldSaveRef = useRef<WorldData | null>(null);
  const profileSyncTimerRef = useRef<number | null>(null);
  const pendingProfileSyncRef = useRef<PlayerProfile | null>(null);
  const questSyncTimerRef = useRef<number | null>(null);
  const pendingQuestDeltasRef = useRef<Partial<Record<QuestTaskKind, number>>>({});
  const pendingQuestWorldRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string, tone: 'info' | 'warn' | 'good' = 'info') => {
    setToast({ msg, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const verifyOnline = useCallback(async () => {
    const status = await probeServerHealth(2200);
    const ok = status === 'online';
    if (ok) {
      missedHeartbeatsRef.current = 0;
    }
    setIsOnline(ok);
    return ok;
  }, []);

  useEffect(() => {
    if (!authToken || authToken.startsWith('local_')) return;
    fetch(apiUrl('/api/player'), {
      headers: { Authorization: `Bearer ${authToken}`, Accept: 'application/json' },
      cache: 'no-store',
    })
      .then(async (res) => {
        if (res.status === 401) {
          setAuthToken(null);
          try {
            localStorage.removeItem(AUTH_STORAGE_KEY);
          } catch {
            // ignore
          }
          return null;
        }
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !ct.includes('application/json')) return null;
        return res.json();
      })
      .then((data) => {
        if (data?.player) {
          setPlayer(data.player);
          try {
            localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: authToken, player: data.player }));
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {});
  }, [authToken]);

  const upgradeSandboxToOnline = useCallback(async () => {
    if (sandboxUpgradeInFlightRef.current) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
    sandboxUpgradeInFlightRef.current = true;
    try {
      const status = await probeServerHealth(2000);
      if (status !== 'online') return false;
      const wName = activeWorldNameRef.current;
      if (wName) {
        const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(wName)}`), {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !ct.includes('application/json')) return false;
        const data = await res.json().catch(() => null);
        if (data?.world) {
          setWorld(data.world);
          setRemotePlayers(
            Array.isArray(data.players)
              ? (data.players as RemotePlayerState[]).filter((p) => p.id !== clientIdRef.current)
              : [],
          );
        }
      }
      missedHeartbeatsRef.current = 0;
      setIsOnline(true);
      setOfflineSandbox(false);
      showToast('Connected to Live Multiplayer!', 'good');
      return true;
    } catch {
      return false;
    } finally {
      sandboxUpgradeInFlightRef.current = false;
    }
  }, [showToast]);

  const handleRetryOnline = useCallback(async () => {
    setRetryingOnline(true);
    const [ok] = await Promise.all([
      offlineSandbox ? upgradeSandboxToOnline() : verifyOnline(),
      new Promise((r) => setTimeout(r, 150)),
    ]);
    setRetryingOnline(false);
    if (ok) {
      if (!offlineSandbox) {
        showToast('Reconnected to Breaworlds 2!', 'good');
      }
    } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('Oops... Please Connect Back to Your Internet to play online.', 'warn');
    } else {
      showToast('Server still waking up — Sandbox will auto-connect to multiplayer!', 'info');
    }
  }, [offlineSandbox, showToast, upgradeSandboxToOnline, verifyOnline]);

  useEffect(() => {
    const onOnline = () => {
      if (offlineSandbox) {
        void upgradeSandboxToOnline();
      } else {
        void verifyOnline();
      }
    };
    const onOffline = () => {
      missedHeartbeatsRef.current = 2;
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const intervalMs = offlineSandbox ? 2500 : 7500;
    const heartbeat = window.setInterval(async () => {
      if (offlineSandbox) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        await upgradeSandboxToOnline();
        return;
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        missedHeartbeatsRef.current = 0;
        lastNetworkOkAtRef.current = Date.now();
        setIsOnline(true);
        return;
      }
      if (Date.now() - lastNetworkOkAtRef.current < 8000 && (typeof navigator === 'undefined' || navigator.onLine)) {
        missedHeartbeatsRef.current = 0;
        setIsOnline(true);
        return;
      }
      const status = await probeServerHealth(2200);
      if (status === 'online') {
        missedHeartbeatsRef.current = 0;
        lastNetworkOkAtRef.current = Date.now();
        setIsOnline(true);
      } else {
        missedHeartbeatsRef.current += 1;
        if (missedHeartbeatsRef.current >= 2 || status === 'offline') {
          setIsOnline(false);
        }
      }
    }, intervalMs);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.clearInterval(heartbeat);
    };
  }, [offlineSandbox, upgradeSandboxToOnline, verifyOnline]);

  const flushWorldSave = useCallback(async () => {
    const pending = pendingWorldSaveRef.current;
    if (!pending) return;
    if (worldSaveTimerRef.current) {
      window.clearTimeout(worldSaveTimerRef.current);
      worldSaveTimerRef.current = null;
    }
    pendingWorldSaveRef.current = null;
    if (offlineSandbox) {
      saveLocalWorld(pending);
      return;
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken && !authToken.startsWith('local_')) headers.Authorization = `Bearer ${authToken}`;
    try {
      const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(pending.name)}`), {
        method: 'PUT',
        headers,
        keepalive: true,
        body: JSON.stringify({
          clientId: clientIdRef.current,
          username: playerSnapshotRef.current.username,
          settingsOnly: true,
          owner: pending.owner,
          worldLockPos: pending.worldLockPos,
          worldLockId: pending.worldLockId,
          worldAccess: pending.worldAccess,
          worldClanAccess: pending.worldClanAccess,
          smallLocks: pending.smallLocks,
          vendingMachines: pending.vendingMachines,
          signs: pending.signs,
          theme: pending.theme,
        }),
      });
      if (res.status === 403) {
        showToast('Protected by an Invisible Lock!', 'warn');
        try {
          const resetRes = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(pending.name)}`), {
            cache: 'no-store',
            headers: { Accept: 'application/json' },
          });
          const resetData = await resetRes.json().catch(() => null);
          if (resetRes.ok && resetData?.world) {
            setWorld(resetData.world);
            saveLocalWorld(resetData.world);
          }
        } catch {
          // ignore
        }
      }
    } catch {
      saveLocalWorld(pending);
    }
  }, [authToken, offlineSandbox, showToast]);

  const flushProfileSync = useCallback(async () => {
    const pending = pendingProfileSyncRef.current;
    if (!pending || !authToken || authToken.startsWith('local_') || offlineSandbox) {
      pendingProfileSyncRef.current = null;
      return;
    }
    if (profileSyncTimerRef.current) {
      window.clearTimeout(profileSyncTimerRef.current);
      profileSyncTimerRef.current = null;
    }
    pendingProfileSyncRef.current = null;
    try {
      await fetch(apiUrl('/api/player/sync'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        keepalive: true,
        body: JSON.stringify({
          gems: pending.gems,
          inventory: pending.inventory,
          wearables: pending.wearables,
          skinColor: pending.skinColor,
          discoveredSplices: pending.discoveredSplices,
        }),
      });
    } catch {
      // ignore transient offline sync error
    }
  }, [authToken, offlineSandbox]);

  const loadWorldList = useCallback(async () => {
    if (offlineSandbox || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setWorldList(listLocalWorlds());
      return;
    }
    try {
      const headers: Record<string, string> = {};
      if (authToken && !authToken.startsWith('local_')) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(apiUrl('/api/worlds'), { cache: 'no-store', headers });
      if (!res.ok) throw new Error('Offline');
      const data = await res.json();
      if (Array.isArray(data.worlds)) {
        setWorldList(data.worlds);
        missedHeartbeatsRef.current = 0;
        setIsOnline(true);
      }
    } catch {
      setWorldList(listLocalWorlds());
      setIsOnline(false);
    }
  }, [authToken, offlineSandbox]);

  const loadClansData = useCallback(async () => {
    if (offlineSandbox || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    try {
      const listRes = await fetch(apiUrl('/api/clans'), { cache: 'no-store' });
      if (listRes.ok) {
        const listData = await listRes.json().catch(() => null);
        if (Array.isArray(listData?.clans)) {
          setAllClans(listData.clans);
        }
      }
      if (authToken && !authToken.startsWith('local_')) {
        const meRes = await fetch(apiUrl('/api/clans/me'), {
          headers: { Authorization: `Bearer ${authToken}`, Accept: 'application/json' },
          cache: 'no-store',
        });
        if (meRes.ok) {
          const meData = await meRes.json().catch(() => null);
          setMyClan(meData?.clan || null);
          if (Array.isArray(meData?.chatHistory)) {
            setClanChatMessages(meData.chatHistory);
          } else if (!meData?.clan) {
            setClanChatMessages([]);
          }
          if (meData?.player) {
            setPlayer((prev) => ({
              ...prev,
              clanId: meData.player.clanId || null,
              clanTag: meData.player.clanTag || null,
              clanName: meData.player.clanName || null,
              ...(meData.player.daily ? { daily: meData.player.daily } : {}),
            }));
          }
          if (!meData?.clan) {
            setChatChannel('world');
          }
        }
      } else {
        setMyClan(null);
        setClanChatMessages([]);
        setChatChannel('world');
      }
    } catch {
      // ignore transient network issues
    }
  }, [authToken, offlineSandbox]);

  useEffect(() => {
    void loadClansData();
  }, [loadClansData]);

  const handleUpdateProfile = useCallback(
    (
      updater: (prev: PlayerProfile) => PlayerProfile,
      skipServerSync = false,
      clearPendingSync = skipServerSync,
    ) => {
      if (clearPendingSync) {
        if (profileSyncTimerRef.current) {
          window.clearTimeout(profileSyncTimerRef.current);
          profileSyncTimerRef.current = null;
        }
        pendingProfileSyncRef.current = null;
      }
      setPlayer((prev) => {
        const next = updater(prev);
        try {
          if (authToken) {
            localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: authToken, player: next }));
          } else {
            localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
          }
        } catch {
          // ignore
        }

        if (authToken?.startsWith('local_')) {
          syncLocalAccountProfile(next);
        } else if (authToken && !offlineSandbox && !skipServerSync) {
          pendingProfileSyncRef.current = next;
          if (profileSyncTimerRef.current) window.clearTimeout(profileSyncTimerRef.current);
          profileSyncTimerRef.current = window.setTimeout(() => {
            const toSync = pendingProfileSyncRef.current;
            pendingProfileSyncRef.current = null;
            profileSyncTimerRef.current = null;
            if (!toSync) return;
            fetch(apiUrl('/api/player/sync'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authToken}`,
              },
              keepalive: true,
              body: JSON.stringify({
                gems: toSync.gems,
                inventory: toSync.inventory,
                wearables: toSync.wearables,
                skinColor: toSync.skinColor,
                discoveredSplices: toSync.discoveredSplices,
              }),
            }).catch(() => {});
          }, 120);
        }
        return next;
      });
    },
    [authToken, offlineSandbox],
  );

  const flushQuestProgress = useCallback(async () => {
    const deltas = pendingQuestDeltasRef.current;
    const worldVisited = pendingQuestWorldRef.current;
    pendingQuestDeltasRef.current = {};
    pendingQuestWorldRef.current = null;
    if (questSyncTimerRef.current) {
      window.clearTimeout(questSyncTimerRef.current);
      questSyncTimerRef.current = null;
    }
    const hasDeltas = Object.values(deltas).some((v) => typeof v === 'number' && v > 0);
    if (!hasDeltas && !worldVisited) return;
    if (!authToken || authToken.startsWith('local_') || offlineSandbox) return;
    try {
      const res = await fetch(apiUrl('/api/quests/progress'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        keepalive: true,
        body: JSON.stringify({ deltas, worldVisited }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.daily) {
        // Keep clearPendingSync=false so pending inventory/gem syncs are never cancelled
        handleUpdateProfile((prev) => ({ ...prev, daily: data.daily }), true, false);
      }
    } catch {
      // Restore unsent deltas so transient network hiccups never drop quest progress
      for (const [k, v] of Object.entries(deltas)) {
        if (typeof v === 'number' && v > 0) {
          const key = k as QuestTaskKind;
          pendingQuestDeltasRef.current[key] = (pendingQuestDeltasRef.current[key] || 0) + v;
        }
      }
      if (worldVisited && !pendingQuestWorldRef.current) {
        pendingQuestWorldRef.current = worldVisited;
      }
    }
  }, [authToken, handleUpdateProfile, offlineSandbox]);

  const recordQuestEvent = useCallback(
    (kind: QuestTaskKind, amount = 1, worldVisitedName?: string) => {
      const inc = Math.max(0, Math.floor(amount));
      if (inc <= 0 && !worldVisitedName) return;
      const todayKey = getUtcDateKey();

      handleUpdateProfile((prev) => {
        const daily = normalizePlayerDailyState(prev.daily, todayKey);
        if (inc > 0 && kind !== 'visit_worlds') {
          daily.progress[kind] = Math.min(9999, (daily.progress[kind] || 0) + inc);
        }
        if (worldVisitedName) {
          const cleanW = worldVisitedName.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18);
          if (cleanW && !daily.visitedWorlds.includes(cleanW)) {
            daily.visitedWorlds.push(cleanW);
            daily.progress.visit_worlds = daily.visitedWorlds.length;
          }
        }
        return { ...prev, daily };
      }, true, false);

      if (authToken && !authToken.startsWith('local_') && !offlineSandbox) {
        if (inc > 0 && kind !== 'visit_worlds') {
          pendingQuestDeltasRef.current[kind] = (pendingQuestDeltasRef.current[kind] || 0) + inc;
        }
        if (worldVisitedName) {
          pendingQuestWorldRef.current = worldVisitedName;
        }
        if (questSyncTimerRef.current) window.clearTimeout(questSyncTimerRef.current);
        questSyncTimerRef.current = window.setTimeout(() => {
          void flushQuestProgress();
        }, 350);
      }
    },
    [authToken, flushQuestProgress, handleUpdateProfile, offlineSandbox],
  );

  const enterWorld = useCallback(
    async (worldName: string, forceLocal = false) => {
      await Promise.all([flushWorldSave(), flushProfileSync(), flushQuestProgress()]);
      const onlineCheck = typeof navigator === 'undefined' || navigator.onLine;
      if (onlineCheck && !forceLocal) {
        try {
          const headers: Record<string, string> = { Accept: 'application/json' };
          if (authToken && !authToken.startsWith('local_')) {
            headers.Authorization = `Bearer ${authToken}`;
          }
          const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(worldName)}`), {
            cache: 'no-store',
            headers,
          });
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!res.ok) {
            if (ct.includes('application/json')) {
              const errData = await res.json().catch(() => ({}));
              const errMsg = errData?.error || `Cannot enter world ${worldName}.`;
              showToast(errMsg, 'warn');
              if (inWorldSessionRef.current) {
                setChatMessages((prev) => [
                  ...prev.slice(-60),
                  {
                    id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    sender: 'System',
                    text: errMsg,
                    kind: 'system',
                    timestamp: Date.now(),
                  },
                ]);
              }
              return;
            }
            throw new Error('Could not load world');
          }
          if (!ct.includes('application/json')) throw new Error('Could not load world');
          const data = await res.json();
          missedHeartbeatsRef.current = 0;
          setIsOnline(true);
          setOfflineSandbox(false);
          setWorld(data.world);
          setRemotePlayers(
            Array.isArray(data.players)
              ? data.players.filter((p: RemotePlayerState) => p.id !== clientIdRef.current)
              : [],
          );
          setActiveModal('none');
          setPhase('PLAYING');
          gameAudio.playPortal();
          if (data.bannedWorld) {
            showToast(
              `Entered banned world ${data.world.name} (Mods Only · banned by ${data.bannedWorld.bannedBy})`,
              'warn',
            );
            setChatMessages((prev) => [
              ...prev.slice(-60),
              {
                id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                sender: 'System',
                text: `[MOD] You entered banned world ${data.world.name} (banned by ${data.bannedWorld.bannedBy}: ${data.bannedWorld.reason}). Only Studio Mods can enter. Type /unbanworld ${data.world.name} to unban.`,
                kind: 'system',
                timestamp: Date.now(),
              },
            ]);
          } else {
            showToast(`Entered world ${data.world.name}`, 'info');
          }
          recordQuestEvent('visit_worlds', 1, data.world.name);
          loadWorldList();
          void loadClansData();
          return;
        } catch {
          // Fall through seamlessly into Offline Sandbox mode only when server is unreachable
        }
      }

      const localWorld = getOrCreateLocalWorld(worldName);
      setOfflineSandbox(true);
      setRemotePlayers([]);
      setWorld(localWorld);
      setWorldList(listLocalWorlds());
      setActiveModal('none');
      setPhase('PLAYING');
      gameAudio.playPortal();
      showToast(`Entered ${localWorld.name} (Syncing Multiplayer...)`, 'info');
      recordQuestEvent('visit_worlds', 1, localWorld.name);
    },
    [authToken, flushProfileSync, flushQuestProgress, flushWorldSave, loadClansData, loadWorldList, recordQuestEvent, showToast],
  );

  const handleStartFromPortal = useCallback(
    (authPlayer: PlayerProfile | null, token: string | null, startWorld = 'WINTER') => {
      if (authPlayer && token) {
        setPlayer(authPlayer);
        setAuthToken(token);
        try {
          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, player: authPlayer }));
        } catch {
          // ignore
        }
      }
      setOfflineSandbox(false);
      void enterWorld(startWorld, false);
    },
    [enterWorld],
  );

  const appendSystemChat = useCallback((text: string) => {
    setChatMessages((prev) => [
      ...prev.slice(-60),
      {
        id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sender: 'System',
        text,
        kind: 'system',
        timestamp: Date.now(),
      },
    ]);
  }, []);

  useEffect(() => {
    if (!superBanner) return;
    const ms = Math.max(500, superBanner.until - Date.now());
    const t = window.setTimeout(() => setSuperBanner(null), ms);
    return () => window.clearTimeout(t);
  }, [superBanner]);

  const inWorldSession = phase !== 'TITLE_MENU';
  const inWorldSessionRef = useRef<boolean>(inWorldSession);
  inWorldSessionRef.current = inWorldSession;

  useEffect(() => {
    if (!inWorldSession || !world?.name || !isOnline || offlineSandbox) {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      if (!inWorldSession) {
        setRemotePlayers([]);
        setChatMessages([]);
        setChatBubbles({});
      }
      return;
    }

    const worldName = world.name;
    let disposed = false;
    let es: EventSource | null = null;
    let sseOpen = false;
    let ws: WebSocket | null = null;
    let wsPingTimer: number | null = null;
    let wsRetryTimer: number | null = null;
    let sseRetryTimer: number | null = null;
    let esCloseDelayTimer: number | null = null;
    let fallbackPollTimer: number | null = null;
    let wsRetryAttempt = 0;
    let lastResyncAt = 0;
    let lastHttpPresenceAt = 0;

    const applyWorldDelta = (prev: WorldData | null, delta: WorldDeltaPayload): WorldData | null => {
      if (!prev || prev.name !== delta.worldName) return prev;
      const nextTiles = [...prev.tiles];
      let nextTrees = prev.trees;
      if (
        (delta.action === 'set_tile' || delta.action === 'break_tile') &&
        typeof delta.tx === 'number' &&
        typeof delta.ty === 'number' &&
        typeof delta.tileId === 'string'
      ) {
        const idx = delta.ty * prev.width + delta.tx;
        if (idx >= 0 && idx < nextTiles.length) {
          nextTiles[idx] = delta.tileId;
        }
      }
      if ((delta.action === 'plant_tree' || delta.action === 'splice_tree') && delta.tree) {
        const t = delta.tree;
        const foundIdx = prev.trees.findIndex((item) => item.x === t.x && item.y === t.y);
        nextTrees = foundIdx >= 0 ? prev.trees.map((item, i) => (i === foundIdx ? t : item)) : [...prev.trees, t];
      } else if (delta.action === 'harvest_tree' && delta.removeTreeAt) {
        const rm = delta.removeTreeAt;
        nextTrees = prev.trees.filter((item) => !(item.x === rm.x && item.y === rm.y));
      }
      return {
        ...prev,
        tiles: nextTiles,
        trees: nextTrees,
        ...(delta.owner !== undefined ? { owner: delta.owner } : {}),
        ...(delta.worldLockPos !== undefined ? { worldLockPos: delta.worldLockPos } : {}),
        ...(delta.worldLockId !== undefined ? { worldLockId: delta.worldLockId } : {}),
        ...(delta.worldAccess !== undefined ? { worldAccess: delta.worldAccess } : {}),
        ...(delta.worldClanAccess !== undefined ? { worldClanAccess: delta.worldClanAccess } : {}),
        ...(delta.smallLocks !== undefined ? { smallLocks: delta.smallLocks } : {}),
        ...(delta.vendingMachines !== undefined ? { vendingMachines: delta.vendingMachines } : {}),
        ...(delta.signs !== undefined ? { signs: delta.signs } : {}),
        ...(delta.theme !== undefined ? { theme: delta.theme } : {}),
        updatedAt: delta.updatedAt || prev.updatedAt,
      };
    };

    const handleRealtimeEvent = (eventName: string, parsed: Record<string, unknown>) => {
      if (disposed || !parsed) return;
      missedHeartbeatsRef.current = 0;
      lastNetworkOkAtRef.current = Date.now();

      if (eventName === 'pong') {
        if (Array.isArray(parsed.players)) {
          setRemotePlayers(
            (parsed.players as RemotePlayerState[]).filter((p) => p.id !== clientIdRef.current),
          );
        }
        return;
      }

      if (eventName === 'players') {
        if (Array.isArray(parsed.players)) {
          setRemotePlayers(
            (parsed.players as RemotePlayerState[]).filter((p) => p.id !== clientIdRef.current),
          );
        }
        return;
      }

      if (eventName === 'player_state') {
        const rp = parsed.player as RemotePlayerState | undefined;
        if (!rp || rp.id === clientIdRef.current) return;
        setRemotePlayers((prev) => {
          const idx = prev.findIndex((item) => item.id === rp.id);
          if (idx < 0) return [...prev, rp];
          const next = [...prev];
          next[idx] = rp;
          return next;
        });
        return;
      }

      if (eventName === 'world_update') {
        const nextWorld = parsed.world as WorldData | undefined;
        if (nextWorld && nextWorld.name === worldName) {
          setWorld(nextWorld);
        }
        return;
      }

      if (eventName === 'world_delta') {
        const delta = parsed.delta as WorldDeltaPayload | undefined;
        if (delta && delta.worldName === worldName) {
          setWorld((prev) => applyWorldDelta(prev, delta));
        }
        return;
      }

      if (eventName === 'drops_update') {
        if (Array.isArray(parsed.droppedItems)) {
          setWorld((prev) =>
            prev && prev.name === worldName
              ? { ...prev, droppedItems: parsed.droppedItems as WorldData['droppedItems'] }
              : prev,
          );
        }
        return;
      }

      if (eventName === 'chat_history') {
        if (Array.isArray(parsed.messages)) {
          setChatMessages((prev) => {
            const now = Date.now();
            const kept = prev.filter(
              (m) => m.kind === 'clan' || (m.sender === 'Server' && now - m.timestamp < 30000),
            );
            const byId = new Map<string, ChatMessage>();
            for (const m of [...kept, ...(parsed.messages as ChatMessage[])]) {
              byId.set(m.id, m);
            }
            return Array.from(byId.values())
              .sort((a, b) => a.timestamp - b.timestamp)
              .slice(-60);
          });
        }
        return;
      }

      if (eventName === 'clan_chat_history') {
        if (Array.isArray(parsed.messages)) {
          const hist = parsed.messages as ChatMessage[];
          setClanChatMessages(hist);
          setChatMessages((prev) => {
            const byId = new Map<string, ChatMessage>();
            for (const m of [...prev, ...hist]) {
              byId.set(m.id, m);
            }
            return Array.from(byId.values())
              .sort((a, b) => a.timestamp - b.timestamp)
              .slice(-60);
          });
        }
        return;
      }

      if (eventName === 'clan_chat') {
        const msg = parsed.message as ChatMessage | undefined;
        if (!msg) return;
        setClanChatMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-59), msg],
        );
        setChatMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-59), msg],
        );
        if (msg.sender !== 'Clan' && msg.sender !== 'Guild' && msg.sender.toLowerCase() !== playerSnapshotRef.current.username.toLowerCase()) {
          gameAudio.playPlace();
        }
        return;
      }

      if (eventName === 'clan_update') {
        const nextClan = (parsed.clan as ClanData | null) ?? null;
        setMyClan(nextClan);
        handleUpdateProfile(
          (prev) => ({
            ...prev,
            clanId: nextClan ? nextClan.id : null,
            clanTag: nextClan ? nextClan.tag : null,
            clanName: nextClan ? nextClan.name : null,
          }),
          true,
        );
        if (!nextClan) {
          setClanChatMessages([]);
          setChatChannel('world');
          if (typeof parsed.kickedBy === 'string') {
            showToast(`Removed from guild by ${parsed.kickedBy}.`, 'warn');
          }
        }
        void loadClansData();
        return;
      }

      if (eventName === 'chat') {
        const msg = parsed.message as ChatMessage | undefined;
        if (!msg) return;
        setChatMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-60), msg],
        );
        if (msg.sender) {
          setChatBubbles((prev) => ({
            ...prev,
            [msg.sender.toLowerCase()]: {
              text: msg.kind === 'emote' ? `* ${msg.text}` : msg.text,
              kind: msg.kind,
              until: Date.now() + 5500,
            },
          }));
        }
        return;
      }

      if (eventName === 'whisper') {
        const msg = parsed.message as ChatMessage | undefined;
        if (!msg) return;
        setChatMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-60), msg],
        );
        if (msg.sender && msg.sender.toLowerCase() !== playerSnapshotRef.current.username.toLowerCase()) {
          setLastWhisperSender(msg.sender);
          gameAudio.playPlace();
        }
        return;
      }

      if (eventName === 'super_broadcast') {
        const msg = parsed.message as ChatMessage | undefined;
        if (!msg) return;
        setChatMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-60), msg],
        );
        setSuperBanner({
          sender: msg.sender,
          text: msg.text,
          world: msg.world,
          until: Date.now() + 7000,
        });
        gameAudio.playGem();
        return;
      }

      if (eventName === 'force_kick') {
        if (parsed.kind === 'ban') {
          try {
            localStorage.removeItem(AUTH_STORAGE_KEY);
          } catch {
            // ignore
          }
          setAuthToken(null);
          setActiveModal('none');
          setWrenchTarget(null);
          setPhase('TITLE_MENU');
          showToast(
            `Banned by ${typeof parsed.by === 'string' ? parsed.by : 'Mod'}${
              typeof parsed.reason === 'string' && parsed.reason ? `: ${parsed.reason}` : ''
            }`,
            'warn',
          );
          return;
        }
        const kickedWorld = typeof parsed.world === 'string' ? parsed.world : worldName;
        setActiveModal('none');
        setWrenchTarget(null);
        if (parsed.kind === 'world_ban') {
          showToast(
            `World ${kickedWorld} was banned by ${typeof parsed.by === 'string' ? parsed.by : 'Mod'}${
              typeof parsed.reason === 'string' && parsed.reason ? ` (${parsed.reason})` : ''
            }!`,
            'warn',
          );
          if (kickedWorld !== 'START') {
            void enterWorld('START');
          } else {
            setPhase('TITLE_MENU');
          }
          return;
        }
        showToast(
          `Kicked from ${kickedWorld} by ${typeof parsed.by === 'string' ? parsed.by : 'player'}.`,
          'warn',
        );
        if (kickedWorld !== 'START') {
          void enterWorld('START');
        } else {
          setPhase('TITLE_MENU');
        }
        return;
      }

      if (eventName === 'force_warp') {
        const dest = typeof parsed.world === 'string' ? parsed.world : 'START';
        const by = typeof parsed.by === 'string' ? parsed.by : 'Staff';
        setActiveModal('none');
        setWrenchTarget(null);
        showToast(`Mod ${by} pulled you to ${dest}!`, 'info');
        void enterWorld(dest);
        return;
      }

      if (eventName === 'mod_warn') {
        const by = typeof parsed.by === 'string' ? parsed.by : 'Staff';
        const warnMsg = typeof parsed.message === 'string' ? parsed.message : 'Follow game rules.';
        showToast(`[STAFF WARNING · ${by}]: ${warnMsg}`, 'warn');
        appendSystemChat(`[STAFF WARNING from ${by}]: ${warnMsg}`);
        return;
      }

      if (eventName === 'profile_sync') {
        const synced = parsed.player as PlayerProfile | undefined;
        if (synced) {
          handleUpdateProfile(() => synced, true);
        }
        if (typeof parsed.notice === 'string' && parsed.notice) {
          gameAudio.playGem();
          showToast(parsed.notice, 'good');
          appendSystemChat(parsed.notice);
        }
        return;
      }

      if (eventName === 'force_kill') {
        setRespawnCounter((c) => c + 1);
        setHp(3);
        setPhase('PLAYING');
        showToast(
          `Mod ${typeof parsed.by === 'string' ? parsed.by : 'Staff'} zapped you back to the White Door!`,
          'warn',
        );
        return;
      }

      if (eventName === 'trade_invite') {
        const tradeObj = parsed.trade as TradeSessionState | undefined;
        const from = typeof parsed.from === 'string' ? parsed.from : tradeObj?.a?.username || '';
        if (tradeObj?.id && from) {
          setIncomingTradeInvite({
            tradeId: tradeObj.id,
            from,
            expiresAt: Date.now() + 60000,
          });
          gameAudio.playPlace();
          showToast(`${from} invited you to Trade!`, 'info');
        }
        return;
      }

      if (eventName === 'trade_state') {
        const tradeObj = parsed.trade as TradeSessionState | undefined;
        if (tradeObj?.id) {
          setIncomingTradeInvite(null);
          setWrenchTarget(null);
          setActiveTrade(tradeObj);
        }
        return;
      }

      if (eventName === 'trade_closed') {
        setActiveTrade(null);
        setIncomingTradeInvite(null);
        const reason = typeof parsed.reason === 'string' ? parsed.reason : '';
        if (reason) {
          showToast(reason, parsed.completed ? 'good' : 'info');
        }
        return;
      }

      if (eventName === 'friend_request') {
        const from = typeof parsed.from === 'string' ? parsed.from : '';
        const synced = parsed.player as PlayerProfile | undefined;
        if (synced) {
          handleUpdateProfile(() => synced, true);
        }
        if (from) {
          setIncomingFriendInvite({
            from,
            expiresAt: Date.now() + 60000,
          });
          gameAudio.playPlace();
          showToast(`${from} sent you a Friend Request!`, 'info');
        }
      }
    };

    const announcePresenceHttp = (force = false) => {
      if (disposed) return;
      const now = Date.now();
      if (!force && now - lastHttpPresenceAt < 750) return;
      lastHttpPresenceAt = now;
      const snap = playerSnapshotRef.current;
      const pos = playerPosRef.current;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const tok = authTokenRef.current;
      if (tok && !tok.startsWith('local_')) headers.Authorization = `Bearer ${tok}`;
      fetch(apiUrl(`/api/worlds/${encodeURIComponent(worldName)}/presence`), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          clientId: clientIdRef.current,
          username: snap.username,
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          facing: pos.facing,
          punching: false,
          wearables: snap.wearables,
          skinColor: snap.skinColor,
        }),
      })
        .then((r) => (r.ok ? r.json().catch(() => null) : null))
        .then((data) => {
          if (disposed || !data?.ok) return;
          lastNetworkOkAtRef.current = Date.now();
          missedHeartbeatsRef.current = 0;
          if (Array.isArray(data.players)) {
            setRemotePlayers(
              (data.players as RemotePlayerState[]).filter((p) => p.id !== clientIdRef.current),
            );
          }
        })
        .catch(() => {});
    };

    const resyncWorldState = () => {
      if (disposed) return;
      const now = Date.now();
      if (now - lastResyncAt < 400) return;
      lastResyncAt = now;
      fetch(apiUrl(`/api/worlds/${encodeURIComponent(worldName)}`), {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })
        .then((r) => (r.ok ? r.json().catch(() => null) : null))
        .then((data) => {
          if (disposed || !data?.world || data.world.name !== worldName) return;
          lastNetworkOkAtRef.current = Date.now();
          missedHeartbeatsRef.current = 0;
          setWorld(data.world);
          if (Array.isArray(data.players)) {
            setRemotePlayers(
              (data.players as RemotePlayerState[]).filter((p) => p.id !== clientIdRef.current),
            );
          }
          if (Array.isArray(data.chatHistory)) {
            setChatMessages((prev) => {
              const byId = new Map<string, ChatMessage>();
              for (const m of [...prev, ...(data.chatHistory as ChatMessage[])]) {
                byId.set(m.id, m);
              }
              return Array.from(byId.values())
                .sort((a, b) => a.timestamp - b.timestamp)
                .slice(-60);
            });
          }
        })
        .catch(() => {});
    };

    const sseEventNames = [
      'players',
      'player_state',
      'world_update',
      'world_delta',
      'drops_update',
      'chat_history',
      'clan_chat_history',
      'clan_chat',
      'clan_update',
      'chat',
      'whisper',
      'super_broadcast',
      'force_kick',
      'force_kill',
      'force_warp',
      'mod_warn',
      'profile_sync',
      'trade_invite',
      'trade_state',
      'trade_closed',
      'friend_request',
    ];

    const startSseFallback = () => {
      if (disposed || es) return;
      if (sseRetryTimer) {
        window.clearTimeout(sseRetryTimer);
        sseRetryTimer = null;
      }
      const snap = playerSnapshotRef.current;
      const tokenParam = authToken && !authToken.startsWith('local_') ? `&token=${encodeURIComponent(authToken)}` : '';
      const streamUrl = apiUrl(
        `/api/worlds/${encodeURIComponent(worldName)}/stream?clientId=${encodeURIComponent(clientIdRef.current)}&username=${encodeURIComponent(snap.username)}${tokenParam}`,
      );
      const source = new EventSource(streamUrl);
      es = source;
      for (const evtName of sseEventNames) {
        source.addEventListener(evtName, (ev) => {
          try {
            const parsed = JSON.parse((ev as MessageEvent).data);
            handleRealtimeEvent(evtName, parsed);
          } catch {
            // ignore malformed frame
          }
        });
      }
      source.onopen = () => {
        if (disposed) return;
        sseOpen = true;
        missedHeartbeatsRef.current = 0;
        lastNetworkOkAtRef.current = Date.now();
        setIsOnline(true);
        announcePresenceHttp(true);
        resyncWorldState();
      };
      source.onerror = () => {
        if (disposed) return;
        sseOpen = false;
        if (source.readyState === EventSource.CLOSED) {
          if (es === source) es = null;
          if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            if (!sseRetryTimer) {
              sseRetryTimer = window.setTimeout(() => {
                sseRetryTimer = null;
                startSseFallback();
              }, 2500);
            }
          }
        }
        resyncWorldState();
      };
    };

    const closeSseGracefully = () => {
      if (esCloseDelayTimer) {
        window.clearTimeout(esCloseDelayTimer);
        esCloseDelayTimer = null;
      }
      if (es) {
        sseOpen = false;
        es.close();
        es = null;
      }
    };

    const connectWebSocket = () => {
      if (disposed || typeof WebSocket === 'undefined') return;
      if (wsPingTimer) {
        window.clearInterval(wsPingTimer);
        wsPingTimer = null;
      }
      const wsEndpoint = wsRetryAttempt % 2 === 1 ? wsUrl('/api/ws') : wsUrl('/ws');
      try {
        const socket = new WebSocket(wsEndpoint);
        ws = socket;
        ws.onopen = () => {
          if (disposed) {
            socket.close();
            return;
          }
          wsRetryAttempt = 0;
          wsRef.current = socket;
          missedHeartbeatsRef.current = 0;
          lastNetworkOkAtRef.current = Date.now();
          setIsOnline(true);

          const snap = playerSnapshotRef.current;
          const pos = playerPosRef.current;
          socket.send(
            JSON.stringify({
              type: 'join',
              world: worldName,
              clientId: clientIdRef.current,
              username: snap.username,
              token: authTokenRef.current || '',
              x: Math.round(pos.x),
              y: Math.round(pos.y),
              facing: pos.facing,
              wearables: snap.wearables,
              skinColor: snap.skinColor,
            }),
          );
          resyncWorldState();

          // Close SSE fallback slightly after WS join so the server never sees a zero-transport gap
          if (es && !esCloseDelayTimer) {
            esCloseDelayTimer = window.setTimeout(closeSseGracefully, 450);
          }

          wsPingTimer = window.setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: 'ping' }));
            }
          }, 5000);
        };

        ws.onmessage = (ev) => {
          if (disposed) return;
          if (es && esCloseDelayTimer) {
            closeSseGracefully();
          }
          try {
            const frame = JSON.parse(String(ev.data)) as { event?: string; data?: Record<string, unknown> };
            if (frame?.event && frame.data) {
              handleRealtimeEvent(frame.event, frame.data);
            }
          } catch {
            // ignore malformed frame
          }
        };

        const handleWsDrop = () => {
          if (wsRef.current === socket) {
            wsRef.current = null;
          }
          if (wsPingTimer) {
            window.clearInterval(wsPingTimer);
            wsPingTimer = null;
          }
          if (esCloseDelayTimer) {
            window.clearTimeout(esCloseDelayTimer);
            esCloseDelayTimer = null;
          }
          if (disposed) return;
          startSseFallback();
          announcePresenceHttp(true);
          resyncWorldState();
          if (!wsRetryTimer) {
            const delay = Math.min(10000, 1200 * Math.pow(1.5, wsRetryAttempt));
            wsRetryAttempt = Math.min(6, wsRetryAttempt + 1);
            wsRetryTimer = window.setTimeout(() => {
              wsRetryTimer = null;
              connectWebSocket();
            }, delay);
          }
        };

        ws.onclose = handleWsDrop;
        ws.onerror = () => {
          // Let onclose trigger fallback & backoff reconnect
        };
      } catch {
        startSseFallback();
      }
    };

    const onVisibilityOrFocus = () => {
      if (disposed || document.visibilityState === 'hidden') return;
      resyncWorldState();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        const snap = playerSnapshotRef.current;
        const pos = playerPosRef.current;
        wsRef.current.send(
          JSON.stringify({
            type: 'presence',
            x: Math.round(pos.x),
            y: Math.round(pos.y),
            facing: pos.facing,
            wearables: snap.wearables,
            skinColor: snap.skinColor,
          }),
        );
      } else {
        announcePresenceHttp(true);
        connectWebSocket();
      }
    };

    const flushAllOnHide = () => {
      void flushWorldSave();
      void flushProfileSync();
      void flushQuestProgress();
    };

    const onVisibilityWithFlush = () => {
      if (document.visibilityState === 'hidden') {
        flushAllOnHide();
      } else {
        onVisibilityOrFocus();
      }
    };

    const sendLeaveBeacon = () => {
      flushAllOnHide();
      const leaveUrl = apiUrl(`/api/worlds/${encodeURIComponent(worldName)}/leave`);
      const payload = JSON.stringify({ clientId: clientIdRef.current });
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const blob = new Blob([payload], { type: 'application/json' });
          navigator.sendBeacon(leaveUrl, blob);
          return;
        }
      } catch {
        // fallback to keepalive fetch
      }
      fetch(leaveUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    };

    startSseFallback();
    announcePresenceHttp(true);
    connectWebSocket();

    // Active HTTP fallback sync when WebSocket is unavailable or behind strict proxies
    fallbackPollTimer = window.setInterval(() => {
      if (disposed) return;
      const wsOpen = Boolean(wsRef.current && wsRef.current.readyState === WebSocket.OPEN);
      if (wsOpen) return;
      announcePresenceHttp(true);
      if (!sseOpen || Date.now() - lastResyncAt >= 2400) {
        resyncWorldState();
      }
    }, 1100);

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityWithFlush);
    window.addEventListener('pagehide', sendLeaveBeacon);

    return () => {
      disposed = true;
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityWithFlush);
      window.removeEventListener('pagehide', sendLeaveBeacon);
      if (wsPingTimer) window.clearInterval(wsPingTimer);
      if (wsRetryTimer) window.clearTimeout(wsRetryTimer);
      if (sseRetryTimer) window.clearTimeout(sseRetryTimer);
      if (esCloseDelayTimer) window.clearTimeout(esCloseDelayTimer);
      if (fallbackPollTimer) window.clearInterval(fallbackPollTimer);
      if (es) es.close();
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      if (!inWorldSessionRef.current || !activeWorldNameRef.current || activeWorldNameRef.current !== worldName) {
        sendLeaveBeacon();
      }
    };
  }, [enterWorld, handleUpdateProfile, inWorldSession, isOnline, loadClansData, offlineSandbox, player.username, showToast, world?.name]);

  const handlePositionBroadcast = useCallback(
    (x: number, y: number, facing: 1 | -1, punching = false) => {
      if (!world?.name || !isOnline || offlineSandbox) return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type: 'presence',
              x,
              y,
              facing,
              punching,
              wearables: player.wearables,
              skinColor: player.skinColor,
            }),
          );
          lastNetworkOkAtRef.current = Date.now();
          return;
        } catch {
          // fallback to HTTP presence below
        }
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken && !authToken.startsWith('local_')) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const targetWorld = world.name;
      fetch(apiUrl(`/api/worlds/${encodeURIComponent(targetWorld)}/presence`), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          clientId: clientIdRef.current,
          username: player.username,
          x,
          y,
          facing,
          punching,
          wearables: player.wearables,
          skinColor: player.skinColor,
        }),
      })
        .then((r) => (r.ok ? r.json().catch(() => null) : null))
        .then((data) => {
          if (data?.ok && activeWorldNameRef.current === targetWorld) {
            lastNetworkOkAtRef.current = Date.now();
            missedHeartbeatsRef.current = 0;
            if (Array.isArray(data.players)) {
              setRemotePlayers(
                (data.players as RemotePlayerState[]).filter((p) => p.id !== clientIdRef.current),
              );
            }
          }
        })
        .catch(() => {
          // Presence updates are best-effort; heartbeat manages offline state
        });
    },
    [authToken, world?.name, isOnline, offlineSandbox, player.username, player.wearables, player.skinColor],
  );

  const handleWorldMutated = useCallback(
    (mutated: WorldData, delta?: ClientWorldDelta) => {
      setWorld(mutated);
      saveLocalWorld(mutated);
      if (offlineSandbox) return;

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken && !authToken.startsWith('local_')) headers.Authorization = `Bearer ${authToken}`;

      if (delta) {
        fetch(apiUrl(`/api/worlds/${encodeURIComponent(mutated.name)}/mutate`), {
          method: 'POST',
          headers,
          keepalive: true,
          body: JSON.stringify({
            clientId: clientIdRef.current,
            username: playerSnapshotRef.current.username,
            action: delta.action,
            tx: delta.tx,
            ty: delta.ty,
            tileId: delta.tileId,
            seedId: delta.tree?.seedId,
            growDurationMs: delta.tree?.growDurationMs,
          }),
        })
          .then(async (res) => {
            if (res.ok) return;
            const errData = await res.json().catch(() => null);
            if ((res.status === 403 || res.status === 409 || res.status === 404) && errData?.world) {
              if (errData.error) showToast(errData.error, 'warn');
              setWorld(errData.world);
              saveLocalWorld(errData.world);
            } else if (res.status >= 500) {
              void verifyOnline();
            }
          })
          .catch(() => {
            void verifyOnline();
          });
        return;
      }

      pendingWorldSaveRef.current = mutated;
      if (worldSaveTimerRef.current) window.clearTimeout(worldSaveTimerRef.current);
      worldSaveTimerRef.current = window.setTimeout(() => {
        worldSaveTimerRef.current = null;
        const toSave = pendingWorldSaveRef.current;
        pendingWorldSaveRef.current = null;
        if (!toSave) return;
        fetch(apiUrl(`/api/worlds/${encodeURIComponent(toSave.name)}`), {
          method: 'PUT',
          headers,
          keepalive: true,
          body: JSON.stringify({
            clientId: clientIdRef.current,
            username: playerSnapshotRef.current.username,
            settingsOnly: true,
            owner: toSave.owner,
            worldLockPos: toSave.worldLockPos,
            worldLockId: toSave.worldLockId,
            worldAccess: toSave.worldAccess,
            worldClanAccess: toSave.worldClanAccess,
            smallLocks: toSave.smallLocks,
            vendingMachines: toSave.vendingMachines,
            signs: toSave.signs,
            theme: toSave.theme,
          }),
        })
          .then(async (res) => {
            if (res.status === 403) {
              showToast('Protected by an Invisible Lock!', 'warn');
              try {
                const resetRes = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(toSave.name)}`), {
                  cache: 'no-store',
                  headers: { Accept: 'application/json' },
                });
                const resetData = await resetRes.json().catch(() => null);
                if (resetRes.ok && resetData?.world) {
                  setWorld(resetData.world);
                  saveLocalWorld(resetData.world);
                }
              } catch {
                // ignore
              }
            } else if (!res.ok) {
              void verifyOnline();
            }
          })
          .catch(() => {
            void verifyOnline();
          });
      }, 60);
    },
    [authToken, offlineSandbox, showToast, verifyOnline],
  );

  const handleHealthChange = useCallback(
    (newHp: number) => {
      setHp(newHp);
      if (newHp <= 0 && phase === 'PLAYING') {
        setPhase('GAME_OVER');
      }
    },
    [phase],
  );

  const handleRespawn = useCallback(() => {
    setRespawnCounter((c) => c + 1);
    setHp(3);
    setPhase('PLAYING');
  }, []);

  const handleToggleSound = useCallback(async () => {
    const res = await gameAudio.toggleSound();
    setSoundEnabled(res.enabled);
    showToast(res.statusText, 'info');
  }, [showToast]);

  const handleBuyProduct = useCallback(
    (productId: string) => {
      const prod = SHOP_PRODUCTS.find((p) => p.id === productId);
      if (!prod) return;
      if (player.gems < prod.price) {
        showToast('Not enough Gems!', 'warn');
        return;
      }
      gameAudio.playGem();
      handleUpdateProfile((prev) => {
        const nextInv = { ...prev.inventory };
        for (const [itemId, qty] of Object.entries(prod.rewardItems)) {
          nextInv[itemId] = (nextInv[itemId] || 0) + qty;
        }
        const nextWearables = { ...prev.wearables };
        if (prod.wearableSlot && prod.wearableId) {
          nextWearables[prod.wearableSlot] = prod.wearableId;
        }
        return {
          ...prev,
          gems: prev.gems - prod.price,
          inventory: nextInv,
          wearables: nextWearables,
        };
      });
      showToast(`Purchased ${prod.name}!`, 'good');
    },
    [handleUpdateProfile, player.gems, showToast],
  );

  const handleToggleWearable = useCallback(
    (slot: 'hat' | 'wings' | 'tool', itemId: string) => {
      handleUpdateProfile((prev) => {
        const isEquipped = prev.wearables[slot] === itemId;
        if (!isEquipped && (prev.inventory[itemId] || 0) <= 0) {
          return prev;
        }
        return {
          ...prev,
          wearables: {
            ...prev.wearables,
            [slot]: isEquipped ? null : itemId,
          },
        };
      });
      gameAudio.playPlace();
    },
    [handleUpdateProfile],
  );

  const handleSaveSkinColor = useCallback(
    (hex: string) => {
      const clean = normalizeSkinColor(hex);
      handleUpdateProfile((prev) => ({ ...prev, skinColor: clean }));
      gameAudio.playPlace();
      showToast('Updated character skin color!', 'good');
    },
    [handleUpdateProfile, showToast],
  );

  const handleDropOrTrash = useCallback(
    async (mode: 'drop' | 'trash', itemId: string, amount: number) => {
      if (!world || itemId === 'fist' || itemId === 'wrench') {
        showToast('You cannot drop or trash that tool.', 'warn');
        return;
      }
      const owned = player.inventory[itemId] || 0;
      const qty = Math.max(1, Math.min(owned, Math.floor(amount)));
      if (owned <= 0 || qty <= 0) {
        showToast('You do not have enough of that item.', 'warn');
        return;
      }

      const itemName = ITEMS[itemId]?.name || itemId;
      const wearableSlot = ITEMS[itemId]?.wearableSlot;

      const deductWithUnequip = (prev: PlayerProfile): PlayerProfile => {
        const nextCount = Math.max(0, (prev.inventory[itemId] || 0) - qty);
        const nextWearables = { ...prev.wearables };
        if (nextCount <= 0 && wearableSlot && nextWearables[wearableSlot] === itemId) {
          nextWearables[wearableSlot] = null;
        }
        return {
          ...prev,
          inventory: {
            ...prev.inventory,
            [itemId]: nextCount,
          },
          wearables: nextWearables,
        };
      };

      if (mode === 'trash') {
        handleUpdateProfile(deductWithUnequip);
        gameAudio.playBreak();
        showToast(`Trashed ${qty}x ${itemName}.`, 'info');
        appendSystemChat(`Trashed ${qty}x ${itemName}.`);
        return;
      }

      const pos = playerPosRef.current;
      const aheadX = pos.x + 12 + pos.facing * 44;
      const aheadY = pos.y + 18;
      const aheadTx = Math.floor(aheadX / 36);
      const aheadTy = Math.floor(aheadY / 36);
      const aheadTileId =
        aheadTx >= 0 && aheadTy >= 0 && aheadTx < world.width && aheadTy < world.height
          ? world.tiles[aheadTy * world.width + aheadTx]
          : 'bedrock';
      const aheadBlocked = Boolean(aheadTileId && aheadTileId !== 'air' && ITEMS[aheadTileId]?.solid);
      const dropX = Math.max(16, Math.min(world.width * 36 - 16, aheadBlocked ? pos.x + 12 : aheadX));
      const dropY = Math.max(16, Math.min(world.height * 36 - 16, aheadBlocked ? pos.y + 18 : aheadY));

      if (offlineSandbox) {
        const localDrop = {
          id: `drop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          itemId,
          count: qty,
          x: dropX,
          y: dropY,
          droppedBy: player.username,
          droppedAt: Date.now(),
        };
        setWorld((prev) => {
          if (!prev) return prev;
          const nextWorld: WorldData = {
            ...prev,
            droppedItems: [...(prev.droppedItems || []), localDrop].slice(-60),
          };
          saveLocalWorld(nextWorld);
          return nextWorld;
        });
        handleUpdateProfile(deductWithUnequip);
        gameAudio.playPlace();
        showToast(`Dropped ${qty}x ${itemName}.`, 'good');
        return;
      }

      try {
        const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/drop`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: clientIdRef.current,
            username: player.username,
            itemId,
            count: qty,
            x: dropX,
            y: dropY,
          }),
        });
        if (!res.ok) throw new Error('Drop failed');
        const data = await res.json();
        handleUpdateProfile(deductWithUnequip);
        if (Array.isArray(data.droppedItems)) {
          setWorld((prev) => (prev ? { ...prev, droppedItems: data.droppedItems } : prev));
        }
        gameAudio.playPlace();
        showToast(`Dropped ${qty}x ${itemName}.`, 'good');
      } catch {
        showToast('Could not drop item right now.', 'warn');
      }
    },
    [appendSystemChat, handleUpdateProfile, offlineSandbox, player.inventory, player.username, showToast, world],
  );

  const handlePickupWorldDrop = useCallback(
    async (dropId: string) => {
      if (!world?.name) return;
      if (offlineSandbox) {
        const idx = (world.droppedItems || []).findIndex((d) => d.id === dropId);
        if (idx < 0) return;
        const picked = world.droppedItems![idx];
        const nextDrops = world.droppedItems!.filter((d) => d.id !== dropId);
        setWorld((prev) => {
          if (!prev) return prev;
          const nextWorld: WorldData = { ...prev, droppedItems: nextDrops };
          saveLocalWorld(nextWorld);
          return nextWorld;
        });
        handleUpdateProfile((prev) => ({
          ...prev,
          inventory: {
            ...prev.inventory,
            [picked.itemId]: (prev.inventory[picked.itemId] || 0) + picked.count,
          },
        }));
        gameAudio.playPlace();
        showToast(`Picked up ${picked.count}x ${ITEMS[picked.itemId]?.name || picked.itemId}!`, 'good');
        return;
      }
      try {
        const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/pickup`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: clientIdRef.current,
            dropId,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const picked = data?.picked;
        if (picked?.itemId && picked?.count > 0) {
          handleUpdateProfile((prev) => ({
            ...prev,
            inventory: {
              ...prev.inventory,
              [picked.itemId]: (prev.inventory[picked.itemId] || 0) + picked.count,
            },
          }));
          if (Array.isArray(data.droppedItems)) {
            setWorld((prev) => (prev ? { ...prev, droppedItems: data.droppedItems } : prev));
          }
          gameAudio.playPlace();
          showToast(`Picked up ${picked.count}x ${ITEMS[picked.itemId]?.name || picked.itemId}!`, 'good');
        }
      } catch {
        // ignore transient errors
      }
    },
    [handleUpdateProfile, offlineSandbox, showToast, world],
  );

  const handleUpdateWorldSettings = useCallback(
    (updater: (prev: WorldData) => WorldData) => {
      setWorld((prev) => {
        if (!prev) return prev;
        const updated = updater(prev);
        handleWorldMutated(updated);
        return updated;
      });
    },
    [handleWorldMutated],
  );

  const handleToggleWorldClanAccess = useCallback(
    (clanId: string, grant: boolean) => {
      if (!world) return;
      handleUpdateWorldSettings((prev) => {
        const cur = prev.worldClanAccess || [];
        const next = grant
          ? cur.includes(clanId)
            ? cur
            : [...cur, clanId]
          : cur.filter((cid) => cid !== clanId);
        return { ...prev, worldClanAccess: next };
      });
      gameAudio.playLock();
      showToast(
        grant
          ? `Shared ${world.name} World Lock access with your guild!`
          : `Revoked guild access from ${world.name}.`,
        grant ? 'good' : 'info',
      );
    },
    [handleUpdateWorldSettings, showToast, world],
  );

  const handleCreateClan = useCallback(
    async (name: string, tag: string, description: string) => {
      if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
        showToast('Sign in online to create a guild.', 'warn');
        return;
      }
      if ((player.gems || 0) < 25000) {
        showToast('You need 25,000 Gems to create a Guild!', 'warn');
        return;
      }
      try {
        await flushProfileSync();
        const res = await fetch(apiUrl('/api/clans/create'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ name, tag, description }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Could not create guild.', 'warn');
          return;
        }
        setMyClan(data.clan || null);
        if (Array.isArray(data.chatHistory)) {
          setClanChatMessages(data.chatHistory);
        }
        if (data.player) {
          handleUpdateProfile(() => data.player, true);
        }
        gameAudio.playGem();
        showToast(`Founded [${data.clan?.tag}] ${data.clan?.name} (-25,000 Gems)!`, 'good');
        void loadClansData();
      } catch {
        showToast('Could not reach guild server.', 'warn');
      }
    },
    [authToken, flushProfileSync, handleUpdateProfile, loadClansData, offlineSandbox, player.gems, showToast],
  );

  const handleJoinClan = useCallback(
    async (clanId: string) => {
      if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
        showToast('Sign in online to join a guild.', 'warn');
        return;
      }
      try {
        const res = await fetch(apiUrl(`/api/clans/${encodeURIComponent(clanId)}/join`), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Could not join guild.', 'warn');
          return;
        }
        setMyClan(data.clan || null);
        if (Array.isArray(data.chatHistory)) {
          setClanChatMessages(data.chatHistory);
        }
        if (data.player) {
          handleUpdateProfile(() => data.player, true);
        }
        gameAudio.playGem();
        showToast(`Joined [${data.clan?.tag}] ${data.clan?.name}!`, 'good');
        void loadClansData();
      } catch {
        showToast('Could not join guild right now.', 'warn');
      }
    },
    [authToken, handleUpdateProfile, loadClansData, offlineSandbox, showToast],
  );

  const handleLeaveClan = useCallback(async () => {
    if (!authToken || authToken.startsWith('local_') || offlineSandbox) return;
    try {
      const res = await fetch(apiUrl('/api/clans/leave'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Could not leave guild.', 'warn');
        return;
      }
      setMyClan(null);
      setClanChatMessages([]);
      setChatChannel('world');
      if (data.player) {
        handleUpdateProfile(() => data.player, true);
      }
      showToast(data.disbanded ? 'Guild disbanded.' : 'Left your guild.', 'info');
      void loadClansData();
    } catch {
      showToast('Could not leave guild right now.', 'warn');
    }
  }, [authToken, handleUpdateProfile, loadClansData, offlineSandbox, showToast]);

  const handleManageClan = useCallback(
    async (payload: {
      action: 'promote' | 'demote' | 'kick' | 'update_desc';
      target?: string;
      description?: string;
    }) => {
      if (!authToken || authToken.startsWith('local_') || offlineSandbox) return;
      try {
        const res = await fetch(apiUrl('/api/clans/manage'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Guild action failed.', 'warn');
          return;
        }
        if (data.clan) setMyClan(data.clan);
        showToast('Updated guild!', 'good');
        void loadClansData();
      } catch {
        showToast('Could not update guild right now.', 'warn');
      }
    },
    [authToken, loadClansData, offlineSandbox, showToast],
  );

  const handleSendClanChat = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
        appendSystemChat('Sign in online and join a guild to use cross-world Guild Chat.');
        return;
      }
      try {
        const res = await fetch(apiUrl('/api/clans/chat'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ text: cleaned, world: world?.name }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          appendSystemChat(data.error || 'Could not send guild message.');
        }
      } catch {
        appendSystemChat('Could not send guild message right now.');
      }
    },
    [appendSystemChat, authToken, offlineSandbox, world?.name],
  );

  const handleConfigureVending = useCallback(
    async (
      tx: number,
      ty: number,
      payload: {
        action: 'stock' | 'withdraw' | 'collect';
        itemId?: string;
        addStock?: number;
        currency?: VendingCurrency;
        priceLocks?: number;
      },
    ) => {
      if (!world) return;
      if (offlineSandbox) {
        const key = `${tx},${ty}`;
        const cur = world.vendingMachines?.[key] || {
          owner: world.smallLocks.find((l) => l.x === tx && l.y === ty)?.owner || world.owner || player.username,
          itemId: null,
          stock: 0,
          currency: 'world_lock' as VendingCurrency,
          priceLocks: 1,
          earnedWorldLocks: 0,
          earnedTitaniumLocks: 0,
        };
        if (payload.action === 'collect') {
          const earnedWL = Math.max(0, Math.floor(cur.earnedWorldLocks || 0));
          const earnedTL = Math.max(0, Math.floor(cur.earnedTitaniumLocks || 0));
          if (earnedWL <= 0 && earnedTL <= 0) {
            showToast('No earned World Locks or Titanium Locks to collect.', 'warn');
            return;
          }
          handleUpdateWorldSettings((prev) => ({
            ...prev,
            vendingMachines: {
              ...(prev.vendingMachines || {}),
              [key]: { ...cur, earnedWorldLocks: 0, earnedTitaniumLocks: 0 },
            },
          }));
          handleUpdateProfile((prev) => ({
            ...prev,
            inventory: {
              ...prev.inventory,
              ...(earnedWL > 0 ? { world_lock: (prev.inventory.world_lock || 0) + earnedWL } : {}),
              ...(earnedTL > 0 ? { titanium_lock: (prev.inventory.titanium_lock || 0) + earnedTL } : {}),
            },
          }));
          gameAudio.playPlace();
          showToast('Collected earned locks!', 'good');
          return;
        }
        if (payload.action === 'withdraw') {
          const earnedWL = Math.max(0, Math.floor(cur.earnedWorldLocks || 0));
          const earnedTL = Math.max(0, Math.floor(cur.earnedTitaniumLocks || 0));
          const returnedItemId = cur.itemId;
          const returnedCount = Math.max(0, Math.floor(cur.stock || 0));
          if ((!returnedItemId || returnedCount <= 0) && earnedWL <= 0 && earnedTL <= 0) {
            showToast('Nothing in stock or earned locks to withdraw.', 'warn');
            return;
          }
          handleUpdateWorldSettings((prev) => ({
            ...prev,
            vendingMachines: {
              ...(prev.vendingMachines || {}),
              [key]: { ...cur, itemId: null, stock: 0, earnedWorldLocks: 0, earnedTitaniumLocks: 0 },
            },
          }));
          handleUpdateProfile((prev) => ({
            ...prev,
            inventory: {
              ...prev.inventory,
              ...(returnedItemId && returnedCount > 0
                ? { [returnedItemId]: (prev.inventory[returnedItemId] || 0) + returnedCount }
                : {}),
              ...(earnedWL > 0 ? { world_lock: (prev.inventory.world_lock || 0) + earnedWL } : {}),
              ...(earnedTL > 0 ? { titanium_lock: (prev.inventory.titanium_lock || 0) + earnedTL } : {}),
            },
          }));
          gameAudio.playPlace();
          showToast('Withdrew vending stock & locks!', 'good');
          return;
        }
        const itemId = payload.itemId || cur.itemId;
        const addQty = Math.max(0, Math.floor(payload.addStock || 0));
        if (!itemId || itemId === 'fist' || itemId === 'wrench') {
          showToast('Select a valid item to sell.', 'warn');
          return;
        }
        const nextStock = (cur.itemId === itemId ? cur.stock : 0) + addQty;
        if (nextStock <= 0) {
          showToast('Stock at least 1 item to list it in the vending machine.', 'warn');
          return;
        }
        if (addQty > (player.inventory[itemId] || 0)) {
          showToast('You do not have enough of that item.', 'warn');
          return;
        }
        const wearableSlot = ITEMS[itemId]?.wearableSlot;
        handleUpdateWorldSettings((prev) => ({
          ...prev,
          vendingMachines: {
            ...(prev.vendingMachines || {}),
            [key]: {
              ...cur,
              itemId,
              stock: nextStock,
              currency: payload.currency === 'titanium_lock' ? 'titanium_lock' : 'world_lock',
              priceLocks: Math.max(1, Math.min(999, Math.floor(payload.priceLocks ?? cur.priceLocks ?? 1))),
            },
          },
        }));
        if (addQty > 0) {
          handleUpdateProfile((prev) => {
            const nextCount = Math.max(0, (prev.inventory[itemId] || 0) - addQty);
            const nextWearables = { ...prev.wearables };
            if (nextCount <= 0 && wearableSlot && nextWearables[wearableSlot] === itemId) {
              nextWearables[wearableSlot] = null;
            }
            return {
              ...prev,
              inventory: { ...prev.inventory, [itemId]: nextCount },
              wearables: nextWearables,
            };
          });
        }
        gameAudio.playPlace();
        showToast('Updated vending stock!', 'good');
        return;
      }

      await flushWorldSave();
      await flushProfileSync();
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken && !authToken.startsWith('local_')) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/vending/configure`), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            username: player.username,
            tx,
            ty,
            ...payload,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Could not update vending machine.', 'warn');
          return;
        }
        if (data.world) setWorld(data.world);
        if (data.player) {
          handleUpdateProfile(() => data.player, true);
        } else if (payload.action === 'collect' || payload.action === 'withdraw') {
          handleUpdateProfile((prev) => {
            const nextInv = { ...prev.inventory };
            if (data.returnedItemId && data.returnedCount) {
              nextInv[data.returnedItemId] = (nextInv[data.returnedItemId] || 0) + data.returnedCount;
            }
            if (data.collectedWorldLocks) {
              nextInv.world_lock = (nextInv.world_lock || 0) + data.collectedWorldLocks;
            }
            if (data.collectedTitaniumLocks) {
              nextInv.titanium_lock = (nextInv.titanium_lock || 0) + data.collectedTitaniumLocks;
            }
            return { ...prev, inventory: nextInv };
          });
        } else if (payload.action === 'stock' && payload.itemId && (payload.addStock || 0) > 0) {
          const itemId = payload.itemId;
          const addQty = payload.addStock || 0;
          const wearableSlot = ITEMS[itemId]?.wearableSlot;
          handleUpdateProfile((prev) => {
            const nextCount = Math.max(0, (prev.inventory[itemId] || 0) - addQty);
            const nextWearables = { ...prev.wearables };
            if (nextCount <= 0 && wearableSlot && nextWearables[wearableSlot] === itemId) {
              nextWearables[wearableSlot] = null;
            }
            return {
              ...prev,
              inventory: {
                ...prev.inventory,
                [itemId]: nextCount,
              },
              wearables: nextWearables,
            };
          });
        }
        gameAudio.playPlace();
        showToast(
          payload.action === 'collect'
            ? 'Collected earned locks!'
            : payload.action === 'withdraw'
            ? 'Withdrew vending stock & locks!'
            : 'Updated vending stock!',
          'good',
        );
      } catch {
        showToast('Could not reach vending server.', 'warn');
      }
    },
    [authToken, flushProfileSync, flushWorldSave, handleUpdateProfile, handleUpdateWorldSettings, offlineSandbox, player.inventory, player.username, showToast, world],
  );

  const handleBuyVending = useCallback(
    async (tx: number, ty: number, qty: number) => {
      if (!world) return;
      const key = `${tx},${ty}`;
      const vend = world.vendingMachines?.[key];
      if (!vend || !vend.itemId || vend.stock < qty) {
        showToast('Not enough stock in this vending machine.', 'warn');
        return;
      }
      const currency: VendingCurrency = vend.currency === 'titanium_lock' ? 'titanium_lock' : 'world_lock';
      const lockLabel = currency === 'titanium_lock' ? 'Titanium Lock' : 'World Lock';
      const unitPrice = Math.max(1, Math.floor(vend.priceLocks ?? 1));
      const totalCost = unitPrice * qty;
      const isSelfBuy = vend.owner.toLowerCase() === player.username.toLowerCase();
      const ownedLocks = player.inventory[currency] || 0;
      if (!isSelfBuy && ownedLocks < totalCost) {
        showToast(`Need ${totalCost} ${lockLabel}${totalCost === 1 ? '' : 's'}!`, 'warn');
        return;
      }
      if (offlineSandbox) {
        const boughtItemId = vend.itemId;
        handleUpdateWorldSettings((prev) => ({
          ...prev,
          vendingMachines: {
            ...(prev.vendingMachines || {}),
            [key]: {
              ...vend,
              stock: vend.stock - qty,
              earnedWorldLocks:
                !isSelfBuy && currency === 'world_lock'
                  ? (vend.earnedWorldLocks || 0) + totalCost
                  : vend.earnedWorldLocks || 0,
              earnedTitaniumLocks:
                !isSelfBuy && currency === 'titanium_lock'
                  ? (vend.earnedTitaniumLocks || 0) + totalCost
                  : vend.earnedTitaniumLocks || 0,
            },
          },
        }));
        handleUpdateProfile((prev) => ({
          ...prev,
          inventory: {
            ...prev.inventory,
            [currency]: isSelfBuy
              ? prev.inventory[currency] || 0
              : Math.max(0, (prev.inventory[currency] || 0) - totalCost),
            [boughtItemId]: (prev.inventory[boughtItemId] || 0) + qty,
          },
        }));
        gameAudio.playGem();
        showToast(`Bought ${qty}x ${ITEMS[boughtItemId]?.name || boughtItemId}!`, 'good');
        return;
      }
      await flushWorldSave();
      await flushProfileSync();
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken && !authToken.startsWith('local_')) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/vending/buy`), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            username: player.username,
            tx,
            ty,
            qty,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Vending purchase failed.', 'warn');
          return;
        }
        if (data.world) setWorld(data.world);
        if (data.player) {
          handleUpdateProfile(() => data.player, true);
        } else {
          handleUpdateProfile((prev) => ({
            ...prev,
            inventory: {
              ...prev.inventory,
              [currency]: isSelfBuy
                ? prev.inventory[currency] || 0
                : Math.max(0, (prev.inventory[currency] || 0) - (data.totalCost || totalCost)),
              [data.itemId]: (prev.inventory[data.itemId] || 0) + (data.qty || qty),
            },
          }));
        }
        gameAudio.playGem();
        showToast(`Bought ${qty}x ${ITEMS[data.itemId]?.name || data.itemId}!`, 'good');
      } catch {
        showToast('Could not complete vending purchase.', 'warn');
      }
    },
    [authToken, flushProfileSync, flushWorldSave, handleUpdateProfile, handleUpdateWorldSettings, offlineSandbox, player.inventory, player.username, showToast, world],
  );

  const handleSaveSign = useCallback(
    async (tx: number, ty: number, text: string) => {
      if (!world) return;
      if (offlineSandbox) {
        handleUpdateWorldSettings((prev) => ({
          ...prev,
          signs: { ...(prev.signs || {}), [`${tx},${ty}`]: text },
        }));
        gameAudio.playPlace();
        showToast('Updated sign text!', 'good');
        return;
      }
      await flushWorldSave();
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken && !authToken.startsWith('local_')) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/sign`), {
          method: 'POST',
          headers,
          body: JSON.stringify({ username: player.username, tx, ty, text }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Could not save sign text.', 'warn');
          return;
        }
        if (data.world) setWorld(data.world);
        gameAudio.playPlace();
        showToast('Updated sign text!', 'good');
      } catch {
        showToast('Could not save sign text right now.', 'warn');
      }
    },
    [authToken, flushWorldSave, handleUpdateWorldSettings, offlineSandbox, player.username, showToast, world],
  );

  const handleClaimDailyLogin = useCallback(async () => {
    const todayKey = getUtcDateKey();
    if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
      const daily = normalizePlayerDailyState(playerSnapshotRef.current.daily, todayKey);
      if (daily.lastLoginClaimDate === todayKey) {
        showToast('You already claimed today’s Daily Login Bonus!', 'info');
        return;
      }
      const dayNumber = getNextLoginDayNumber(daily, todayKey);
      const reward = DAILY_LOGIN_REWARDS[dayNumber - 1] || DAILY_LOGIN_REWARDS[0];
      daily.loginStreak = dayNumber;
      daily.lastLoginClaimDate = todayKey;
      handleUpdateProfile((prev) => {
        const nextInv = { ...prev.inventory };
        for (const ri of reward.rewardItems) {
          nextInv[ri.itemId] = (nextInv[ri.itemId] || 0) + ri.qty;
        }
        return {
          ...prev,
          gems: prev.gems + reward.rewardGems,
          inventory: nextInv,
          daily,
        };
      });
      gameAudio.playQuestReward();
      showToast(`Claimed Day ${dayNumber} Bonus (+${reward.rewardGems} Gems)!`, 'good');
      return;
    }

    try {
      await flushProfileSync();
      await flushQuestProgress();
      const res = await fetch(apiUrl('/api/quests/daily-login'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Could not claim Daily Login Bonus.', 'warn');
        return;
      }
      if (data.player) {
        handleUpdateProfile(() => data.player, true);
      }
      gameAudio.playQuestReward();
      showToast(
        `Claimed Day ${data.dayNumber} Bonus (+${data.reward?.rewardGems || 0} Gems)!`,
        'good',
      );
    } catch {
      showToast('Could not reach quests server.', 'warn');
    }
  }, [authToken, flushProfileSync, flushQuestProgress, handleUpdateProfile, offlineSandbox, showToast]);

  const handleClaimQuest = useCallback(
    async (questId: string) => {
      const todayKey = getUtcDateKey();
      if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
        const daily = normalizePlayerDailyState(playerSnapshotRef.current.daily, todayKey);
        const quest = generateDailyQuestsForDate(todayKey).find((q) => q.id === questId);
        if (!quest) return;
        const prog =
          quest.kind === 'visit_worlds'
            ? Math.max(daily.progress.visit_worlds || 0, daily.visitedWorlds.length)
            : daily.progress[quest.kind] || 0;
        if (daily.claimedQuestIds.includes(quest.id)) {
          showToast('Quest reward already claimed today!', 'info');
          return;
        }
        if (prog < quest.target) {
          showToast(`Progress needed: ${prog}/${quest.target}.`, 'warn');
          return;
        }
        daily.claimedQuestIds.push(quest.id);
        handleUpdateProfile((prev) => {
          const nextInv = { ...prev.inventory };
          for (const ri of quest.rewardItems) {
            nextInv[ri.itemId] = (nextInv[ri.itemId] || 0) + ri.qty;
          }
          return {
            ...prev,
            gems: prev.gems + quest.rewardGems,
            inventory: nextInv,
            daily,
          };
        });
        gameAudio.playQuestReward();
        showToast(`Completed "${quest.title}" (+${quest.rewardGems} Gems)!`, 'good');
        return;
      }

      try {
        await flushProfileSync();
        await flushQuestProgress();
        const res = await fetch(apiUrl('/api/quests/claim'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ questId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Could not claim quest reward.', 'warn');
          return;
        }
        if (data.player) {
          handleUpdateProfile(() => data.player, true);
        }
        gameAudio.playQuestReward();
        showToast(
          `Completed "${data.quest?.title || 'Daily Quest'}" (+${data.quest?.rewardGems || 0} Gems)!`,
          'good',
        );
      } catch {
        showToast('Could not claim quest reward right now.', 'warn');
      }
    },
    [authToken, flushProfileSync, flushQuestProgress, handleUpdateProfile, offlineSandbox, showToast],
  );

  const handleClaimAllBonus = useCallback(async () => {
    const todayKey = getUtcDateKey();
    if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
      const daily = normalizePlayerDailyState(playerSnapshotRef.current.daily, todayKey);
      const quests = generateDailyQuestsForDate(todayKey);
      if (daily.allBonusClaimed || !quests.every((q) => daily.claimedQuestIds.includes(q.id))) {
        showToast('Complete and claim all 4 daily quests first!', 'warn');
        return;
      }
      daily.allBonusClaimed = true;
      handleUpdateProfile((prev) => {
        const nextInv = { ...prev.inventory };
        for (const ri of ALL_QUESTS_BONUS_REWARD.rewardItems) {
          nextInv[ri.itemId] = (nextInv[ri.itemId] || 0) + ri.qty;
        }
        return {
          ...prev,
          gems: prev.gems + ALL_QUESTS_BONUS_REWARD.rewardGems,
          inventory: nextInv,
          daily,
        };
      });
      gameAudio.playQuestReward();
      showToast('Opened Daily Master Chest (+300 Gems & 1 World Lock)!', 'good');
      return;
    }

    try {
      await flushProfileSync();
      await flushQuestProgress();
      const res = await fetch(apiUrl('/api/quests/claim-all-bonus'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Could not open Daily Master Chest.', 'warn');
        return;
      }
      if (data.player) {
        handleUpdateProfile(() => data.player, true);
      }
      gameAudio.playQuestReward();
      showToast('Opened Daily Master Chest (+300 Gems & 1 World Lock)!', 'good');
    } catch {
      showToast('Could not open Daily Master Chest right now.', 'warn');
    }
  }, [authToken, flushProfileSync, flushQuestProgress, handleUpdateProfile, offlineSandbox, showToast]);

  const handleRequestTrade = useCallback(
    async (targetUsername: string) => {
      if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
        showToast('Sign in online with a registered account to trade.', 'warn');
        return;
      }
      try {
        await flushProfileSync();
        const res = await fetch(apiUrl('/api/trade/request'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ targetUsername }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || `Could not invite ${targetUsername} to trade.`, 'warn');
          return;
        }
        showToast(`Sent trade request to ${targetUsername}! Waiting for response...`, 'info');
      } catch {
        showToast('Could not reach trade service right now.', 'warn');
      }
    },
    [authToken, flushProfileSync, offlineSandbox, showToast],
  );

  const handleRespondTrade = useCallback(
    async (tradeId: string, accept: boolean) => {
      setIncomingTradeInvite(null);
      if (!authToken || authToken.startsWith('local_')) return;
      try {
        if (accept) await flushProfileSync();
        const res = await fetch(apiUrl('/api/trade/respond'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ tradeId, accept }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Trade request expired.', 'warn');
          return;
        }
        if (accept && data.trade) {
          setWrenchTarget(null);
          setActiveTrade(data.trade);
        }
      } catch {
        showToast('Failed to respond to trade.', 'warn');
      }
    },
    [authToken, flushProfileSync, showToast],
  );

  const handleUpdateTrade = useCallback(
    async (items: Record<string, number>, gems: number) => {
      if (!activeTrade || !authToken || authToken.startsWith('local_')) return;
      try {
        const res = await fetch(apiUrl('/api/trade/update'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ tradeId: activeTrade.id, items, gems }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Could not update trade offer.', 'warn');
          return;
        }
        if (data.trade) setActiveTrade(data.trade);
      } catch {
        showToast('Trade sync failed.', 'warn');
      }
    },
    [activeTrade, authToken, showToast],
  );

  const handleConfirmTrade = useCallback(async () => {
    if (!activeTrade || !authToken || authToken.startsWith('local_')) return;
    try {
      const res = await fetch(apiUrl('/api/trade/confirm'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ tradeId: activeTrade.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Could not confirm trade.', 'warn');
        return;
      }
      if (data.completed) {
        if (data.player) handleUpdateProfile(() => data.player, true);
        setActiveTrade(null);
        gameAudio.playGem();
        showToast('Trade completed!', 'good');
      } else if (data.trade) {
        setActiveTrade(data.trade);
      }
    } catch {
      showToast('Could not confirm trade right now.', 'warn');
    }
  }, [activeTrade, authToken, handleUpdateProfile, showToast]);

  const handleCancelTrade = useCallback(async () => {
    if (!activeTrade) return;
    const tid = activeTrade.id;
    setActiveTrade(null);
    if (!authToken || authToken.startsWith('local_')) return;
    await fetch(apiUrl('/api/trade/cancel'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ tradeId: tid }),
    }).catch(() => {});
  }, [activeTrade, authToken]);

  const handleFriendAction = useCallback(
    async (targetUsername: string, currentState: 'none' | 'incoming' | 'friends') => {
      if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
        showToast('Sign in online with a registered account to add friends.', 'warn');
        return;
      }
      try {
        const endpoint =
          currentState === 'friends'
            ? '/api/friends/remove'
            : currentState === 'incoming'
            ? '/api/friends/respond'
            : '/api/friends/request';
        const body =
          currentState === 'incoming'
            ? { fromUsername: targetUsername, accept: true }
            : { targetUsername };
        const res = await fetch(apiUrl(endpoint), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Could not update friend list.', 'warn');
          return;
        }
        if (data.player) {
          handleUpdateProfile(() => data.player, true);
        }
        if (currentState === 'friends') {
          showToast(`Removed ${targetUsername} from your friends.`, 'info');
        } else if (data.status === 'accepted' || currentState === 'incoming') {
          gameAudio.playGem();
          showToast(`You and ${targetUsername} are now friends!`, 'good');
        } else if (data.status === 'pending') {
          showToast(`Friend request to ${targetUsername} is already pending.`, 'info');
        } else {
          gameAudio.playPlace();
          showToast(`Sent friend request to ${targetUsername}!`, 'good');
        }
      } catch {
        showToast('Could not reach friend service right now.', 'warn');
      }
    },
    [authToken, handleUpdateProfile, offlineSandbox, showToast],
  );

  const handleRespondFriend = useCallback(
    async (fromUsername: string, accept: boolean) => {
      setIncomingFriendInvite(null);
      if (!authToken || authToken.startsWith('local_')) return;
      try {
        const res = await fetch(apiUrl('/api/friends/respond'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ fromUsername, accept }),
        });
        const data = await res.json().catch(() => ({}));
        if (data.player) {
          handleUpdateProfile(() => data.player, true);
        }
        if (res.ok && accept) {
          gameAudio.playGem();
          showToast(`Added ${fromUsername} as a friend!`, 'good');
        }
      } catch {
        // ignore
      }
    },
    [authToken, handleUpdateProfile, showToast],
  );

  const handleWarpMainWorld = useCallback(
    async (targetUsername: string) => {
      const defaultMsg = "You cannot visit other player's main worlds until in our next update.";
      let serverMsg = defaultMsg;
      let fallbackWorld = 'TRADE';
      try {
        const headers: Record<string, string> = {};
        if (authToken && !authToken.startsWith('local_')) {
          headers.Authorization = `Bearer ${authToken}`;
        }
        const res = await fetch(
          apiUrl(`/api/player/${encodeURIComponent(targetUsername)}/main-world`),
          { headers, cache: 'no-store' },
        );
        const data = await res.json().catch(() => ({}));
        if (typeof data?.error === 'string' && data.error.trim()) {
          serverMsg = data.error.trim();
        }
        if (typeof data?.fallbackWorld === 'string' && data.fallbackWorld.trim()) {
          fallbackWorld = data.fallbackWorld.trim();
        }
      } catch {
        // Use exact fallback server error & TRADE destination if unreachable
      }

      // First show the server error message in chat text & toast
      setChatMessages((prev) => [
        ...prev.slice(-60),
        {
          id: `srv_err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          sender: 'Server',
          text: serverMsg,
          kind: 'system',
          timestamp: Date.now(),
        },
      ]);
      showToast(serverMsg, 'warn');

      // Then warp to TRADE after a brief moment so the player sees the chat error first
      if (world?.name !== fallbackWorld) {
        await new Promise((resolve) => window.setTimeout(resolve, 900));
        await enterWorld(fallbackWorld);
      }
    },
    [authToken, enterWorld, showToast, world?.name],
  );

  const handleReportPlayer = useCallback(
    async (targetUsername: string, reason: string, note: string): Promise<boolean> => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken && !authToken.startsWith('local_')) {
          headers.Authorization = `Bearer ${authToken}`;
        }
        const res = await fetch(apiUrl('/api/report'), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            reporterUsername: player.username,
            targetUsername,
            worldName: world?.name || 'START',
            reason,
            note,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Could not submit report.', 'warn');
          return false;
        }
        showToast(`Report against ${targetUsername} sent to Studio Mods. Thank you!`, 'good');
        appendSystemChat(`Submitted report against ${targetUsername} (${reason}).`);
        return true;
      } catch {
        showToast('Could not submit report right now.', 'warn');
        return false;
      }
    },
    [appendSystemChat, authToken, player.username, showToast, world?.name],
  );

  const handleChatInput = useCallback(
    async (rawText: string) => {
      if (!world) return;
      const trimmed = rawText.trim();
      if (!trimmed) return;

      const isMod =
        Boolean(authToken && !authToken.startsWith('local_')) &&
        isCreatorMod(player.username);

      const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken && !authToken.startsWith('local_')) authHeaders.Authorization = `Bearer ${authToken}`;

      if (trimmed.startsWith('/')) {
        const spaceIdx = trimmed.indexOf(' ');
        const cmd = (spaceIdx === -1 ? trimmed.slice(1) : trimmed.slice(1, spaceIdx)).toLowerCase();
        const args = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();

        if (cmd === 'help' || cmd === '?') {
          const topic = args.toLowerCase();
          if (topic === 'guild' || topic === 'guilds' || topic === 'g') {
            appendSystemChat(
              'Guild Commands: /guild (panel), /g <msg>, /gonline, /ginfo, /gcreate <TAG> <NAME>, /gjoin <TAG|NAME>, /gleave, /gpromote <name>, /gdemote <name>, /gkick <name>, /gdesc <text>',
            );
            return;
          }
          if (topic === 'mod' || topic === 'mods' || topic === 'staff') {
            if (!isMod) {
              appendSystemChat('Mod commands are restricted to Studio Mods (Mailbox / Bitdawn / dan). Type /help for Player & Guild commands.');
              return;
            }
            appendSystemChat(
              'Mod Commands: /banworld <world> [reason], /unbanworld <world>, /bannedworlds, /reports, /ban <name> [reason], /unban <name>, /mute <name> [mins], /unmute <name>, /kill <name>, /pull <name>, /goto <name>, /warn <name> <msg>, /announce <msg>, /givegems <name> <amt>, /find <item> [qty], /clearworlddrops, /inspect <name>',
            );
            return;
          }
          appendSystemChat(
            'Player: /quests, /daily, /trade <name>, /friends, /addfriend <name>, /warp <world>, /home, /who, /staff, /locks, /pos, /stats, /gems, /msg <name> <text>, /r <text>, /me <act>, /sb <text>, /kick <name>, /drop [qty|all], /trash [qty|all], /spawn, /color, /worlds, /shop, /bag, /recipes, /clear | Emotes: /dance, /wave, /cheer, /laugh, /cry, /afk, /love, /sleep, /wink, /shrug, /gg, /flex, /sit',
          );
          appendSystemChat(
            isMod
              ? 'Guild: /guild, /g <msg>, /gonline, /ginfo, /gcreate, /gjoin, /gleave | Mod: /help mod (includes /banworld, /reports, /pull, /goto, /givegems, /find, /ban, /mute)'
              : 'Guild: /guild, /g <msg>, /gonline, /ginfo, /gcreate <TAG> <NAME>, /gjoin <TAG|NAME>, /gleave · Type /help guild for more.',
          );
          return;
        }

        if (cmd === 'trade') {
          const target = args.split(/\s+/)[0]?.trim();
          if (!target) {
            appendSystemChat('Usage: /trade <username> (or click/wrench any player!)');
            return;
          }
          await handleRequestTrade(target);
          return;
        }
        if (cmd === 'addfriend' || cmd === 'friend') {
          const target = args.split(/\s+/)[0]?.trim();
          if (!target) {
            appendSystemChat('Usage: /addfriend <username>');
            return;
          }
          await handleFriendAction(target, 'none');
          return;
        }
        if (cmd === 'friends' || cmd === 'fl') {
          if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
            appendSystemChat('Sign in online to view your Friends list.');
            return;
          }
          try {
            const res = await fetch(apiUrl('/api/friends'), {
              headers: { Authorization: `Bearer ${authToken}` },
              cache: 'no-store',
            });
            const data = await res.json().catch(() => ({}));
            const list: Array<{ username: string; onlineWorld: string | null }> = Array.isArray(data.friends)
              ? data.friends
              : [];
            if (list.length === 0) {
              appendSystemChat('Friends (0): Click or wrench a player to Add Friend!');
            } else {
              appendSystemChat(
                `Friends (${list.length}): ${list
                  .map((f) => `${f.username} (${f.onlineWorld ? `@${f.onlineWorld}` : 'Offline'})`)
                  .join(', ')}`,
              );
            }
          } catch {
            appendSystemChat('Could not load friends list right now.');
          }
          return;
        }

        if (cmd === 'quests' || cmd === 'quest') {
          setActiveModal('quests');
          return;
        }
        if (cmd === 'daily' || cmd === 'checkin') {
          const todayKey = getUtcDateKey();
          const dailyState = normalizePlayerDailyState(player.daily, todayKey);
          if (dailyState.lastLoginClaimDate !== todayKey) {
            await handleClaimDailyLogin();
          } else {
            setActiveModal('quests');
          }
          return;
        }
        if (cmd === 'worlds') {
          loadWorldList();
          setActiveModal('worlds');
          return;
        }
        if (cmd === 'shop') {
          setActiveModal('shop');
          return;
        }
        if (cmd === 'bag' || cmd === 'inv' || cmd === 'inventory') {
          setActiveModal('bag');
          return;
        }
        if (cmd === 'recipes' || cmd === 'splice' || cmd === 'splices') {
          setActiveModal('recipes');
          return;
        }
        if (cmd === 'home') {
          const myOwned = worldList.find(
            (w) => w.owner && w.owner.toLowerCase() === player.username.toLowerCase() && !w.banned,
          );
          await enterWorld(myOwned ? myOwned.name : 'START');
          return;
        }
        if (cmd === 'pos' || cmd === 'coords') {
          const p = playerPosRef.current;
          appendSystemChat(
            `Position in ${world.name}: X=${Math.floor((p.x + 12) / 36)}, Y=${Math.floor((p.y + 18) / 36)}`,
          );
          return;
        }
        if (cmd === 'locks' || cmd === 'lock' || cmd === 'owner') {
          const worldOwnerLabel = world.invisibleLock
            ? isMod || world.owner?.toLowerCase() === player.username.toLowerCase()
              ? `Invisible Lock (${world.owner})`
              : 'Open World'
            : world.owner
            ? `${world.owner} (Access: ${(world.worldAccess || []).join(', ') || 'None'})`
            : 'Unclaimed World';
          appendSystemChat(
            `World ${world.name} Lock: ${worldOwnerLabel} · Area Locks: ${world.smallLocks.length}`,
          );
          return;
        }
        if (cmd === 'stats' || cmd === 'profile' || cmd === 'playtime') {
          const uniqueItems = Object.values(player.inventory).filter((n) => n > 0).length;
          const guildLabel = myClan ? `[${myClan.tag}] ${myClan.name}` : 'None';
          appendSystemChat(
            `${player.username} Stats — Gems: ${player.gems.toLocaleString()} · Guild: ${guildLabel} · Backpack Items: ${uniqueItems} · Splices: ${player.discoveredSplices.length}`,
          );
          return;
        }

        // Guild Commands
        if (cmd === 'gonline') {
          if (!authToken || authToken.startsWith('local_') || offlineSandbox) {
            appendSystemChat('Sign in online and join a guild to check online guildmates.');
            return;
          }
          try {
            const res = await fetch(apiUrl('/api/clans/online'), {
              headers: { Authorization: `Bearer ${authToken}` },
              cache: 'no-store',
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              appendSystemChat(data.error || 'Could not fetch online guild members.');
              return;
            }
            const list: Array<{ username: string; role: string; world: string }> = Array.isArray(data.online)
              ? data.online
              : [];
            if (list.length === 0) {
              appendSystemChat(`[${data.clan?.tag}] Online (0): No guildmates online right now.`);
            } else {
              appendSystemChat(
                `[${data.clan?.tag}] Online (${list.length}): ${list
                  .map((m) => `${m.username} (${m.role} @${m.world})`)
                  .join(', ')}`,
              );
            }
          } catch {
            appendSystemChat('Could not check online guildmates right now.');
          }
          return;
        }
        if (cmd === 'ginfo' || cmd === 'glist') {
          if (!myClan) {
            appendSystemChat('You are not in a guild. Use /guild or /gcreate <TAG> <NAME>.');
            return;
          }
          const membersSummary = myClan.members
            .map((m) => `${m.username}${m.role !== 'member' ? ` (${m.role})` : ''}`)
            .join(', ');
          appendSystemChat(
            `Guild [${myClan.tag}] ${myClan.name} (${myClan.members.length}/60) — Leader: ${myClan.leader} — "${myClan.description}" | Members: ${membersSummary}`,
          );
          return;
        }
        if (cmd === 'gcreate') {
          const sp = args.indexOf(' ');
          if (sp <= 0) {
            appendSystemChat('Usage: /gcreate <TAG> <Guild Name> (Cost: 25,000 Gems)');
            return;
          }
          const tag = args.slice(0, sp).trim();
          const name = args.slice(sp + 1).trim();
          await handleCreateClan(name, tag, `${name} guild in Breaworlds 2.`);
          return;
        }
        if (cmd === 'gjoin') {
          if (!args) {
            appendSystemChat('Usage: /gjoin <TAG or Guild Name>');
            return;
          }
          const q = args.toLowerCase();
          const found = allClans.find(
            (c) => c.tag.toLowerCase() === q || c.name.toLowerCase() === q || c.name.toLowerCase().includes(q),
          );
          if (!found) {
            appendSystemChat(`No guild found matching "${args}". Open /guild to browse.`);
            return;
          }
          await handleJoinClan(found.id);
          return;
        }
        if (cmd === 'gleave') {
          if (!myClan) {
            appendSystemChat('You are not currently in a guild.');
            return;
          }
          await handleLeaveClan();
          return;
        }
        if (cmd === 'gpromote' || cmd === 'gdemote' || cmd === 'gkick') {
          const target = args.split(/\s+/)[0]?.trim();
          if (!target) {
            appendSystemChat(`Usage: /${cmd} <username>`);
            return;
          }
          const action =
            cmd === 'gpromote' ? 'promote' : cmd === 'gdemote' ? 'demote' : 'kick';
          await handleManageClan({ action, target });
          return;
        }
        if (cmd === 'gdesc') {
          if (!args) {
            appendSystemChat('Usage: /gdesc <guild description>');
            return;
          }
          await handleManageClan({ action: 'update_desc', description: args });
          return;
        }

        if (cmd === 'clan' || cmd === 'guild' || cmd === 'c' || cmd === 'g') {
          if (args) {
            await handleSendClanChat(args);
          } else {
            void loadClansData();
            setActiveModal('clan');
          }
          return;
        }
        if (cmd === 'color' || cmd === 'skin') {
          setActiveModal('skin');
          return;
        }
        if (cmd === 'clear') {
          setChatMessages([]);
          return;
        }
        if (cmd === 'gems') {
          appendSystemChat(`You currently have ${player.gems.toLocaleString()} Gems.`);
          return;
        }
        if (cmd === 'who' || cmd === 'online') {
          const names = [player.username, ...remotePlayers.map((r) => r.username)];
          appendSystemChat(`Players in ${world.name} (${names.length}): ${names.join(', ')}`);
          return;
        }
        if (cmd === 'staff' || cmd === 'mods') {
          try {
            const res = await fetch(apiUrl('/api/staff'), { cache: 'no-store' });
            const data = await res.json().catch(() => ({}));
            const serverStaff: Array<{ username: string; world: string }> = Array.isArray(data?.staff)
              ? data.staff
              : [];
            const merged = new Map<string, { username: string; world: string }>();
            for (const entry of serverStaff) {
              if (entry?.username) {
                merged.set(entry.username.toLowerCase(), entry);
              }
            }
            if (isMod && !merged.has(player.username.toLowerCase())) {
              merged.set(player.username.toLowerCase(), {
                username: player.username,
                world: world.name,
              });
            }
            for (const rp of remotePlayers) {
              if (isCreatorMod(rp.username) && !merged.has(rp.username.toLowerCase())) {
                merged.set(rp.username.toLowerCase(), {
                  username: rp.username,
                  world: world.name,
                });
              }
            }
            const staffList = Array.from(merged.values());
            if (staffList.length === 0) {
              appendSystemChat('Staff Online (0): No mods are online right now.');
            } else {
              const formatted = staffList.map((s) => `${s.username} (@${s.world})`).join(', ');
              appendSystemChat(`Staff Online (${staffList.length}): ${formatted}`);
            }
          } catch {
            appendSystemChat('Could not check online staff right now.');
          }
          return;
        }
        if (cmd === 'spawn' || cmd === 'respawn') {
          handleRespawn();
          appendSystemChat('Teleported back to the White Door.');
          return;
        }
        if (cmd === 'warp' || cmd === 'go' || cmd === 'join') {
          const dest = args.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18);
          if (!dest) {
            appendSystemChat('Usage: /warp <WORLD_NAME>');
            return;
          }
          void enterWorld(dest);
          return;
        }
        if (cmd === 'drop' || cmd === 'trash') {
          if (selectedItemId === 'fist' || selectedItemId === 'wrench') {
            appendSystemChat(`Select a block, seed, or lock first to ${cmd} it.`);
            return;
          }
          const owned = player.inventory[selectedItemId] || 0;
          if (owned <= 0) {
            appendSystemChat('You have none of that item left.');
            return;
          }
          const qty = args.toLowerCase() === 'all' ? owned : Math.max(1, Math.min(owned, Number(args) || 1));
          await handleDropOrTrash(cmd, selectedItemId, qty);
          return;
        }

        if (cmd === 'kick') {
          const target = args.split(/\s+/)[0]?.trim();
          if (!target) {
            appendSystemChat('Usage: /kick <username>');
            return;
          }
          try {
            const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/kick`), {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({
                username: player.username,
                target,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              appendSystemChat(data.error || `Could not kick ${target}.`);
            } else {
              showToast(data.message || `Kicked ${target}!`, 'good');
            }
          } catch {
            appendSystemChat('Could not process /kick right now.');
          }
          return;
        }

        if (cmd === 'find') {
          if (!isMod) {
            appendSystemChat('Only Studio Mods (Mailbox / Bitdawn / dan) can use /find.');
            return;
          }
          if (!args) {
            appendSystemChat('Usage: /find <item name> [qty]');
            return;
          }
          const tokens = args.split(/\s+/);
          let qty = 1;
          let queryStr = args;
          const lastNum = Number(tokens[tokens.length - 1]);
          if (tokens.length > 1 && Number.isFinite(lastNum) && lastNum >= 1) {
            qty = Math.min(200, Math.floor(lastNum));
            queryStr = tokens.slice(0, -1).join(' ');
          }
          const q = queryStr.trim().toLowerCase();
          const matches = Object.values(ITEMS).filter((it) => {
            if (it.id === 'fist' || it.id === 'wrench') return false;
            if (it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q)) return true;
            return Boolean(it.searchAliases?.some((al) => al.toLowerCase().includes(q)));
          });
          if (matches.length === 0) {
            appendSystemChat(`No item found matching "${queryStr}".`);
            return;
          }
          const top = matches[0];
          try {
            await flushProfileSync();
            const res = await fetch(apiUrl('/api/mod/find'), {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({ itemId: top.id, count: qty }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              appendSystemChat(data.error || 'Could not grant item.');
              return;
            }
            if (data.player) {
              handleUpdateProfile(() => data.player, true);
            }
            if (top.category !== 'wearable') {
              setSelectedItemId(top.id);
            }
            gameAudio.playGem();
            const also = matches
              .slice(1, 7)
              .map((m) => m.name)
              .join(', ');
            appendSystemChat(
              `[${player.username} /find] Granted ${qty}x ${top.name}!${also ? ` Other matches: ${also}` : ''}`,
            );
            showToast(`Found ${qty}x ${top.name}!`, 'good');
          } catch {
            appendSystemChat('Failed to reach /find service.');
          }
          return;
        }

        // Mod Commands
        const modCommands = new Set([
          'ban',
          'unban',
          'mute',
          'unmute',
          'kill',
          'banworld',
          'unbanworld',
          'bannedworlds',
          'reports',
          'pull',
          'goto',
          'tp',
          'givegems',
          'warn',
          'announce',
          'notice',
          'clearworlddrops',
          'inspect',
        ]);
        if (modCommands.has(cmd)) {
          if (!isMod) {
            appendSystemChat(`Only Studio Mods (Mailbox / Bitdawn / dan) can use /${cmd}.`);
            return;
          }
          const mappedCmd = cmd === 'tp' ? 'goto' : cmd === 'notice' ? 'announce' : cmd;
          const sp = args.indexOf(' ');
          const firstArg = (sp === -1 ? args : args.slice(0, sp)).trim();
          const restArg = sp === -1 ? '' : args.slice(sp + 1).trim();

          if (mappedCmd === 'announce' && !args) {
            appendSystemChat('Usage: /announce <message>');
            return;
          }
          if (
            mappedCmd !== 'bannedworlds' &&
            mappedCmd !== 'reports' &&
            mappedCmd !== 'clearworlddrops' &&
            mappedCmd !== 'announce' &&
            !firstArg
          ) {
            const usageMap: Record<string, string> = {
              ban: 'Usage: /ban <username> [reason]',
              unban: 'Usage: /unban <username>',
              mute: 'Usage: /mute <username> [minutes]',
              unmute: 'Usage: /unmute <username>',
              kill: 'Usage: /kill <username>',
              banworld: 'Usage: /banworld <WORLD_NAME> [reason]',
              unbanworld: 'Usage: /unbanworld <WORLD_NAME>',
              pull: 'Usage: /pull <username>',
              goto: 'Usage: /goto <username>',
              givegems: 'Usage: /givegems <username> <amount>',
              warn: 'Usage: /warn <username> <message>',
              inspect: 'Usage: /inspect <username>',
            };
            appendSystemChat(usageMap[mappedCmd] || `Usage: /${cmd} <target>`);
            return;
          }
          if (mappedCmd === 'givegems' && (!Number.isFinite(Number(restArg)) || Number(restArg) < 1)) {
            appendSystemChat('Usage: /givegems <username> <amount>');
            return;
          }

          try {
            if (mappedCmd === 'givegems') await flushProfileSync();
            const res = await fetch(apiUrl('/api/mod/command'), {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({
                command: mappedCmd,
                target: firstArg,
                worldName: world.name,
                reason:
                  mappedCmd === 'ban' || mappedCmd === 'banworld'
                    ? restArg
                    : mappedCmd === 'warn'
                    ? restArg
                    : undefined,
                text: mappedCmd === 'announce' ? args : mappedCmd === 'warn' ? restArg : undefined,
                minutes: mappedCmd === 'mute' ? Number(restArg) || 10 : undefined,
                amount: mappedCmd === 'givegems' ? Number(restArg) : undefined,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              appendSystemChat(data.error || `Mod command /${cmd} failed.`);
              return;
            }
            if (data.player) {
              handleUpdateProfile(() => data.player, true);
            }
            if (mappedCmd === 'bannedworlds') {
              const list: Array<{ worldName: string; reason: string; bannedBy: string }> =
                Array.isArray(data.worlds) ? data.worlds : [];
              if (list.length === 0) {
                appendSystemChat('Banned Worlds (0): No worlds are currently banned.');
              } else {
                appendSystemChat(
                  `Banned Worlds (${list.length}): ${list
                    .map((bw) => `${bw.worldName} (by ${bw.bannedBy}: ${bw.reason})`)
                    .join(', ')}`,
                );
              }
              return;
            }
            if (mappedCmd === 'reports') {
              const reps: Array<{ reporter: string; target: string; world: string; reason: string }> =
                Array.isArray(data.reports) ? data.reports : [];
              if (reps.length === 0) {
                appendSystemChat('Player Reports (0): No reports logged.');
              } else {
                appendSystemChat(
                  `Recent Reports (${reps.length}): ${reps
                    .slice(0, 6)
                    .map((r) => `${r.target} in ${r.world} (${r.reason}) by ${r.reporter}`)
                    .join(' | ')}`,
                );
              }
              return;
            }
            if (mappedCmd === 'inspect' && data.info) {
              const inf = data.info;
              appendSystemChat(
                `[Inspect ${inf.username}] Online: ${inf.onlineWorld || 'Offline'} · Gems: ${
                  inf.gems !== null ? Number(inf.gems).toLocaleString() : '?'
                } · Guild: ${inf.clanTag ? `[${inf.clanTag}] ${inf.clanName}` : 'None'} · Items: ${
                  inf.uniqueItems
                } · Ban: ${inf.isBanned ? 'YES' : 'No'} · Mute: ${inf.mutedMins ? `${inf.mutedMins}m` : 'No'}`,
              );
              return;
            }
            if (mappedCmd === 'goto' && data.targetWorld) {
              showToast(data.message || `Warping to ${data.targetWorld}...`, 'info');
              await enterWorld(data.targetWorld);
              return;
            }
            if (mappedCmd === 'banworld' || mappedCmd === 'unbanworld') {
              void loadWorldList();
            }
            showToast(data.message || `Executed /${cmd}.`, 'good');
            if (data.message) appendSystemChat(`[MOD] ${data.message}`);
          } catch {
            appendSystemChat(`Could not execute /${cmd} right now.`);
          }
          return;
        }

        const emotes: Record<string, string> = {
          dance: 'breaks into a happy dance!',
          wave: 'waves hello!',
          cheer: 'cheers excitedly!',
          laugh: 'laughs out loud!',
          cry: 'sheds a blocky tear.',
          afk: 'is away from keyboard.',
          love: 'sends good vibes!',
          sleep: 'yawns sleepily... zZz',
          wink: 'winks playfully!',
          shrug: 'shrugs ¯\\_(ツ)_/¯',
          gg: 'says GG, well played!',
          flex: 'flexes heroically!',
          sit: 'takes a quick breather.',
        };

        if (cmd === 'me' || emotes[cmd]) {
          const emoteText = cmd === 'me' ? args : emotes[cmd];
          if (!emoteText) {
            appendSystemChat('Usage: /me <action>');
            return;
          }
          const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/chat`), {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              clientId: clientIdRef.current,
              username: player.username,
              kind: 'emote',
              text: emoteText,
            }),
          }).catch(() => null);
          if (res && !res.ok) {
            const data = await res.json().catch(() => ({}));
            if (data.error) appendSystemChat(data.error);
          }
          return;
        }

        if (cmd === 'msg' || cmd === 'w' || cmd === 'tell' || cmd === 'pm' || cmd === 'r') {
          let target = '';
          let msgBody = '';
          if (cmd === 'r') {
            if (!lastWhisperSender) {
              appendSystemChat('Nobody has whispered you yet.');
              return;
            }
            target = lastWhisperSender;
            msgBody = args;
          } else {
            const sp = args.indexOf(' ');
            if (sp <= 0) {
              appendSystemChat('Usage: /msg <username> <message>');
              return;
            }
            target = args.slice(0, sp).trim();
            msgBody = args.slice(sp + 1).trim();
          }
          if (!msgBody) {
            appendSystemChat('Please type a message to send.');
            return;
          }
          try {
            const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/chat`), {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({
                clientId: clientIdRef.current,
                username: player.username,
                kind: 'whisper',
                target,
                text: msgBody,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              appendSystemChat(data.error || `Player "${target}" is offline.`);
            }
          } catch {
            appendSystemChat('Could not send whisper right now.');
          }
          return;
        }

        if (cmd === 'sb' || cmd === 'broadcast') {
          if (!args) {
            appendSystemChat('Usage: /sb <message> (50 Gems, free for studio founders)');
            return;
          }
          const isFounder = isCreatorMod(player.username);
          if (!isFounder && player.gems < 50) {
            appendSystemChat('Super Broadcast costs 50 Gems!');
            return;
          }
          try {
            const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/chat`), {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({
                clientId: clientIdRef.current,
                username: player.username,
                kind: 'sb',
                text: args,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              appendSystemChat(data.error || 'Could not send Super Broadcast.');
              return;
            }
            if (!isFounder) {
              handleUpdateProfile((prev) => ({ ...prev, gems: Math.max(0, prev.gems - 50) }));
            }
          } catch {
            appendSystemChat('Could not send Super Broadcast right now.');
          }
          return;
        }

        appendSystemChat(`Unknown command "/${cmd}". Type /help for commands.`);
        return;
      }

      // Regular chat message (routes to dedicated Clan channel when toggled)
      if (chatChannel === 'clan' && (myClan || player.clanId)) {
        await handleSendClanChat(trimmed);
        return;
      }

      if (offlineSandbox) {
        setChatMessages((prev) => [
          ...prev.slice(-60),
          {
            id: `local_${Date.now()}`,
            sender: player.username,
            text: trimmed,
            kind: 'chat',
            timestamp: Date.now(),
          },
        ]);
        return;
      }
      try {
        const res = await fetch(apiUrl(`/api/worlds/${encodeURIComponent(world.name)}/chat`), {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            clientId: clientIdRef.current,
            username: player.username,
            kind: 'chat',
            text: trimmed,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (data.error) appendSystemChat(data.error);
        }
      } catch {
        appendSystemChat('Could not send message right now.');
      }
    },
    [
      allClans,
      appendSystemChat,
      authToken,
      chatChannel,
      enterWorld,
      flushProfileSync,
      handleClaimDailyLogin,
      handleCreateClan,
      handleDropOrTrash,
      handleFriendAction,
      handleJoinClan,
      handleLeaveClan,
      handleManageClan,
      handleRequestTrade,
      handleRespawn,
      handleSendClanChat,
      handleUpdateProfile,
      lastWhisperSender,
      loadClansData,
      loadWorldList,
      myClan,
      offlineSandbox,
      player.clanId,
      player.daily,
      player.discoveredSplices.length,
      player.gems,
      player.inventory,
      player.username,
      remotePlayers,
      selectedItemId,
      showToast,
      world,
      worldList,
    ],
  );

  // Hotbar items list (Fist + Wrench + blocks/seeds/locks with quantity > 0, keeping selected item pinned)
  const hotbarItems = useMemo(() => {
    const list: Array<{ id: string; count: number }> = [
      { id: 'fist', count: 1 },
      { id: 'wrench', count: 1 },
    ];
    for (const [id, count] of Object.entries(player.inventory)) {
      if (id === 'fist' || id === 'wrench' || count <= 0) continue;
      const item = ITEMS[id];
      if (!item || item.category === 'wearable') continue;
      list.push({ id, count });
    }
    const topTen = list.slice(0, 10);
    if (
      selectedItemId !== 'fist' &&
      selectedItemId !== 'wrench' &&
      (player.inventory[selectedItemId] || 0) > 0 &&
      ITEMS[selectedItemId]?.category !== 'wearable' &&
      !topTen.some((s) => s.id === selectedItemId)
    ) {
      topTen[9] = { id: selectedItemId, count: player.inventory[selectedItemId] };
    }
    return topTen;
  }, [player.inventory, selectedItemId]);

  // Keep selected item valid if a stack runs out
  useEffect(() => {
    if (
      selectedItemId !== 'fist' &&
      selectedItemId !== 'wrench' &&
      (player.inventory[selectedItemId] || 0) <= 0
    ) {
      setSelectedItemId('fist');
    }
  }, [player.inventory, selectedItemId]);

  // Global keyboard shortcuts during play (`1-9`, `Esc`, `B`, `R`, `I`, `Enter`)
  useEffect(() => {
    if (phase === 'TITLE_MENU') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.key === 'Escape') {
        if (activeTrade) {
          void handleCancelTrade();
        } else if (itemAction) {
          setItemAction(null);
        } else if (wrenchTarget) {
          setWrenchTarget(null);
        } else if (chatOpen) {
          setChatOpen(false);
        } else if (activeModal !== 'none') {
          setActiveModal('none');
        } else if (phase === 'PLAYING') {
          setPhase('PAUSED');
        } else if (phase === 'PAUSED') {
          setPhase('PLAYING');
        }
        return;
      }
      if (phase === 'PLAYING' && activeModal === 'none' && !wrenchTarget && !activeTrade && !itemAction) {
        if (e.key === 'Enter' || e.key.toLowerCase() === 't') {
          e.preventDefault();
          setChatOpen(true);
          return;
        }
        const digit = Number(e.key);
        if (digit >= 1 && digit <= 9 && hotbarItems[digit - 1]) {
          setSelectedItemId(hotbarItems[digit - 1].id);
        } else if (e.key === '0' && hotbarItems[9]) {
          setSelectedItemId(hotbarItems[9].id);
        } else if (e.key.toLowerCase() === 'b') {
          setActiveModal('shop');
        } else if (e.key.toLowerCase() === 'r') {
          setActiveModal('recipes');
        } else if (e.key.toLowerCase() === 'i') {
          setActiveModal('bag');
        } else if (e.key.toLowerCase() === 'g') {
          void loadClansData();
          setActiveModal('clan');
        } else if (e.key.toLowerCase() === 'q') {
          setActiveModal('quests');
        } else if (e.key.toLowerCase() === 'm') {
          setShowRadar((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, activeTrade, chatOpen, handleCancelTrade, hotbarItems, itemAction, loadClansData, phase, wrenchTarget]);

  if (phase === 'TITLE_MENU' || !world) {
    return (
      <>
        <TitlePortal
          onStartGame={handleStartFromPortal}
          existingPlayer={authToken ? player : null}
          existingToken={authToken}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isPausedOrModal =
    phase !== 'PLAYING' ||
    activeModal !== 'none' ||
    wrenchTarget !== null ||
    activeTrade !== null ||
    itemAction !== null ||
    (!isOnline && !offlineSandbox);

  const canDropOrTrashSelected =
    selectedItemId !== 'fist' &&
    selectedItemId !== 'wrench' &&
    (player.inventory[selectedItemId] || 0) > 0;

  const hasQuestAlert = hasClaimableDailyRewards(player.daily);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#141926] select-none">
      {/* Isolated 60fps Game Viewport */}
      <GameCanvas
        world={world}
        player={player}
        selectedItemId={selectedItemId}
        paused={isPausedOrModal}
        remotePlayers={remotePlayers}
        chatBubbles={chatBubbles}
        playerPosRef={playerPosRef}
        onPositionBroadcast={handlePositionBroadcast}
        onWrenchInspect={(target) => {
          void loadClansData();
          setWrenchTarget(target);
        }}
        onPickupWorldDrop={handlePickupWorldDrop}
        onQuestEvent={(kind, amt) => recordQuestEvent(kind, amt)}
        onUpdateProfile={handleUpdateProfile}
        onWorldMutated={handleWorldMutated}
        onToast={showToast}
        onHealthChange={handleHealthChange}
        onRespawnTrigger={respawnCounter}
        showRadar={showRadar}
        onFpsChange={setFps}
      />

      {/* Low-Occlusion HUD Overlay (pointer-events-none wrapper, no backdrop-filter) */}
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3">
        {/* Top Row: Left Stats + Chat Cluster & Right Action Cluster */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col items-start">
            {/* Top-Left World & Status Cluster */}
            <div className="pointer-events-auto flex flex-wrap items-center gap-3 px-3.5 py-2 bg-[#18181d]/92 border-2 border-[#3d3e47] rounded-[3px] shadow-md">
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-bold text-[#f3e6b3] tracking-wide">
                  {world.name}
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-sans text-slate-300">
                  {world.invisibleLock
                    ? world.owner?.toLowerCase() === player.username.toLowerCase() || isCreatorMod(player.username)
                      ? `Open World (Invisible Lock: ${world.owner})`
                      : 'Open World'
                    : world.owner
                    ? `Locked: ${world.owner}`
                    : 'Open World'}
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-mono tabular-nums text-emerald-300">
                  {remotePlayers.length + 1} online
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`text-xs font-mono tabular-nums ${
                    fps >= 50
                      ? 'text-emerald-300'
                      : fps >= 30
                      ? 'text-amber-300'
                      : 'text-rose-300'
                  }`}
                  aria-label={`${fps} frames per second`}
                >
                  {fps} FPS
                </span>
                {offlineSandbox && (
                  <button
                    type="button"
                    disabled={retryingOnline}
                    onClick={() => void handleRetryOnline()}
                    className="px-2 py-0.5 text-[11px] font-bold rounded-[3px] bg-amber-900/90 hover:bg-amber-800 border border-amber-500/70 text-amber-100 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {retryingOnline ? 'Syncing...' : 'Syncing MP'}
                  </button>
                )}
              </div>

              <span className="text-slate-600" aria-hidden="true">
                |
              </span>

              <div className="flex items-center gap-1.5" aria-label={`Health ${hp} of 3`}>
                {[0, 1, 2].map((i) => (
                  <svg
                    key={i}
                    viewBox="0 0 20 20"
                    className="w-4 h-4"
                    fill={i < hp ? '#ef4444' : '#334155'}
                  >
                    <path d="M10 17.5l-1.45-1.32C4.4 12.36 2 10.28 2 7.5 2 5.42 3.42 4 5.5 4c1.24 0 2.43.65 3.1 1.65L10 7.2l1.4-1.55C12.07 4.65 13.26 4 14.5 4 16.58 4 18 5.42 18 7.5c0 2.78-2.4 4.86-6.55 8.68L10 17.5z" />
                  </svg>
                ))}
                <span className="text-xs font-mono tabular-nums text-slate-200 ml-0.5">
                  {hp}/3
                </span>
              </div>

              <span className="text-slate-600" aria-hidden="true">
                |
              </span>

              <div className="flex items-center gap-1.5">
                <svg viewBox="0 0 16 16" className="w-4 h-4" fill="#10b981">
                  <polygon points="8,1 14,8 8,15 2,8" />
                </svg>
                <span className="text-sm font-mono font-bold tabular-nums text-emerald-300">
                  {player.gems.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Live World & Clan Chat Overlay */}
            <ChatOverlay
              messages={chatMessages}
              chatOpen={chatOpen}
              onSetChatOpen={setChatOpen}
              onSendInput={handleChatInput}
              clanTag={myClan?.tag || player.clanTag}
              chatChannel={chatChannel}
              onSetChatChannel={setChatChannel}
              prefillText={chatPrefill}
              onClearPrefill={() => setChatPrefill(null)}
            />
          </div>

          {/* Top-Right Compact Controls */}
          <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap justify-end">
            <button
              type="button"
              onClick={() => setActiveModal('quests')}
              className={`relative px-3 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap shrink-0 ${
                hasQuestAlert
                  ? 'bg-amber-900/90 hover:bg-amber-800 border-2 border-amber-400/80 text-amber-100'
                  : 'game-btn'
              }`}
            >
              {hasQuestAlert ? 'Quests · Ready' : 'Quests'}
            </button>
            <button
              type="button"
              onClick={() => {
                loadWorldList();
                setActiveModal('worlds');
              }}
              className="game-btn px-3 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              Worlds
            </button>
            <button
              type="button"
              onClick={() => {
                void loadClansData();
                setActiveModal('clan');
              }}
              className={`px-3 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap ${
                myClan || player.clanTag
                  ? 'bg-cyan-900/90 hover:bg-cyan-800 border-2 border-cyan-500/70 text-cyan-100'
                  : 'game-btn'
              }`}
            >
              {myClan?.tag || player.clanTag ? `Guild [${myClan?.tag || player.clanTag}]` : 'Guilds'}
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('bag')}
              className="game-btn px-3 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              Bag
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('skin')}
              className="game-btn px-3 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              Color
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('shop')}
              className="game-btn px-3 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              Shop
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('recipes')}
              className="game-btn px-3 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              Recipes
            </button>
            <button
              type="button"
              onClick={() => setShowRadar((prev) => !prev)}
              title="Toggle World Radar [M]"
              className={`hidden md:inline-block px-2.5 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap shrink-0 ${
                showRadar
                  ? 'bg-[#2d3e52] border-2 border-[#f3e6b3] text-[#f3e6b3]'
                  : 'game-btn'
              }`}
            >
              Radar
            </button>
            <button
              type="button"
              onClick={handleToggleSound}
              className="game-btn px-2.5 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap shrink-0"
            >
              {soundEnabled ? '🔊' : '🔇'}
            </button>
            <button
              type="button"
              onClick={() => setPhase('PAUSED')}
              className="game-btn px-3 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap shrink-0"
            >
              Pause
            </button>
          </div>
        </div>

        {/* Center-Top Super Broadcast, Trade/Friend Invites & Event Toast */}
        <div className="self-center flex flex-col items-center gap-1.5 mt-1">
          {incomingTradeInvite && incomingTradeInvite.expiresAt > Date.now() && (
            <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-[3px] border-2 border-emerald-400/80 bg-[#14231d]/95 text-emerald-100 text-xs sm:text-sm font-semibold shadow-lg">
              <span>{incomingTradeInvite.from} wants to Trade!</span>
              <button
                type="button"
                onClick={() => void handleRespondTrade(incomingTradeInvite.tradeId, true)}
                className="px-2.5 py-1 rounded-[2px] bg-emerald-600 hover:bg-emerald-500 border border-emerald-900 text-xs font-bold text-white cursor-pointer"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => void handleRespondTrade(incomingTradeInvite.tradeId, false)}
                className="px-2.5 py-1 rounded-[2px] bg-rose-900 hover:bg-rose-800 border border-rose-950 text-xs font-bold text-rose-100 cursor-pointer"
              >
                Decline
              </button>
            </div>
          )}
          {incomingFriendInvite && incomingFriendInvite.expiresAt > Date.now() && (
            <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-[3px] border-2 border-sky-400/80 bg-[#141f2e]/95 text-sky-100 text-xs sm:text-sm font-semibold shadow-lg">
              <span>Friend Request from {incomingFriendInvite.from}!</span>
              <button
                type="button"
                onClick={() => void handleRespondFriend(incomingFriendInvite.from, true)}
                className="px-2.5 py-1 rounded-[2px] bg-sky-600 hover:bg-sky-500 border border-sky-900 text-xs font-bold text-white cursor-pointer"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => void handleRespondFriend(incomingFriendInvite.from, false)}
                className="px-2.5 py-1 rounded-[2px] bg-slate-800 hover:bg-slate-700 border border-slate-900 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Ignore
              </button>
            </div>
          )}
          {superBanner && (
            <div className="px-4 py-1.5 rounded-[3px] border border-amber-400/80 bg-[#2b1f05]/95 text-amber-200 text-xs sm:text-sm font-bold shadow-lg">
              Super Broadcast · {superBanner.sender}{superBanner.world ? ` @ ${superBanner.world}` : ''}: {superBanner.text}
            </div>
          )}
          {toast && (
            <div
              role="status"
              className={`px-4 py-1.5 rounded-[3px] border text-sm font-semibold shadow-lg ${
                toast.tone === 'warn'
                  ? 'bg-[#450a0a]/95 border-rose-500/70 text-rose-100'
                  : toast.tone === 'good'
                  ? 'bg-[#052e16]/95 border-emerald-500/70 text-emerald-100'
                  : 'bg-[#18181d]/95 border-[#485468] text-[#f3e6b3]'
              }`}
            >
              {toast.msg}
            </div>
          )}
        </div>

        {/* Bottom-Center Hotbar + Drop/Trash Quick Actions */}
        <div className="self-center flex flex-col items-center gap-1.5">
          <div className="pointer-events-auto flex items-center gap-1.5 p-1.5 bg-[#18181d]/92 border-2 border-[#3d3e47] rounded-[3px] shadow-lg overflow-x-auto max-w-[52vw] sm:max-w-[66vw] md:max-w-[95vw]">
            {hotbarItems.map((slot, idx) => {
              const item = ITEMS[slot.id];
              if (!item) return null;
              const selected = selectedItemId === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setSelectedItemId(slot.id)}
                  title={`${item.name} — ${item.description}`}
                  className={`relative w-12 h-12 rounded-[3px] border-2 flex flex-col items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#2d3e52] border-[#f3e6b3]'
                      : 'bg-[#14151a] border-[#2b2d38] hover:border-[#4f6b8c]'
                  }`}
                >
                  <span className="absolute top-0.5 left-1 text-[10px] font-mono text-slate-400">
                    {idx === 9 ? '0' : idx + 1}
                  </span>

                  <ItemIcon itemId={slot.id} size={28} />

                  {item.id !== 'fist' && item.id !== 'wrench' && (
                    <span className="absolute bottom-0.5 right-1 text-[11px] font-mono font-bold tabular-nums text-white pixel-shadow">
                      {slot.count}
                    </span>
                  )}
                </button>
              );
            })}

            {canDropOrTrashSelected && (
              <div className="flex flex-col gap-1 pl-1.5 border-l border-[#3d3e47] shrink-0">
                <button
                  type="button"
                  onClick={() => setItemAction({ mode: 'drop', itemId: selectedItemId })}
                  className="game-btn px-2.5 py-0.5 text-[11px] font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
                >
                  Drop
                </button>
                <button
                  type="button"
                  onClick={() => setItemAction({ mode: 'trash', itemId: selectedItemId })}
                  className="px-2.5 py-0.5 text-[11px] font-bold rounded-[3px] bg-rose-900/80 hover:bg-rose-800 border border-rose-950 text-rose-100 cursor-pointer whitespace-nowrap"
                >
                  Trash
                </button>
              </div>
            )}
          </div>
          <div className="text-xs font-sans text-slate-200/90 pixel-shadow text-center">
            Selected: <span className="font-semibold text-[#f3e6b3]">{ITEMS[selectedItemId]?.name}</span> · Left-Click Act · F Punch · M Radar · Enter Chat · I Bag
          </div>
        </div>
      </div>

      {/* Modals */}
      {activeModal === 'worlds' && (
        <WorldModal
          currentWorld={world.name}
          worlds={worldList}
          onSelectWorld={enterWorld}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'shop' && (
        <ShopModal
          player={player}
          onBuyProduct={handleBuyProduct}
          onToggleWearable={handleToggleWearable}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'recipes' && (
        <SpliceModal
          discovered={player.discoveredSplices}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'bag' && (
        <BackpackModal
          player={player}
          selectedItemId={selectedItemId}
          onSelectItem={setSelectedItemId}
          onToggleWearable={handleToggleWearable}
          onOpenItemAction={(mode, itemId) => setItemAction({ mode, itemId })}
          onChangeColor={() => setActiveModal('skin')}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'skin' && (
        <SkinColorModal
          currentColor={player.skinColor || DEFAULT_SKIN_COLOR}
          wearables={player.wearables}
          onSaveColor={handleSaveSkinColor}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'clan' && (
        <ClanModal
          player={player}
          clan={myClan}
          allClans={allClans}
          clanChatMessages={clanChatMessages}
          world={world}
          isAuthenticated={Boolean(authToken && !authToken.startsWith('local_'))}
          offlineSandbox={offlineSandbox}
          onRefreshClans={() => void loadClansData()}
          onCreateClan={handleCreateClan}
          onJoinClan={handleJoinClan}
          onLeaveClan={handleLeaveClan}
          onManageClan={handleManageClan}
          onSendClanChat={handleSendClanChat}
          onToggleWorldClanAccess={handleToggleWorldClanAccess}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'quests' && (
        <QuestsModal
          player={player}
          isAuthenticated={Boolean(authToken && !authToken.startsWith('local_'))}
          onClaimDailyLogin={handleClaimDailyLogin}
          onClaimQuest={handleClaimQuest}
          onClaimAllBonus={handleClaimAllBonus}
          onClose={() => setActiveModal('none')}
        />
      )}

      {wrenchTarget && (
        <WrenchModal
          key={`${wrenchTarget.kind}_${'tx' in wrenchTarget ? `${wrenchTarget.tx}_${wrenchTarget.ty}` : wrenchTarget.username}`}
          target={wrenchTarget}
          world={world}
          player={player}
          allClans={allClans}
          onUpdateWorldSettings={handleUpdateWorldSettings}
          onWhisperPlayer={(uname) => setChatPrefill(`/msg ${uname} `)}
          onTradePlayer={(uname) => void handleRequestTrade(uname)}
          onFriendAction={handleFriendAction}
          onWarpMainWorld={handleWarpMainWorld}
          onReportPlayer={handleReportPlayer}
          onQuickCommand={handleChatInput}
          onConfigureVending={handleConfigureVending}
          onBuyVending={handleBuyVending}
          onSaveSign={handleSaveSign}
          onOpenSkinColor={() => {
            setWrenchTarget(null);
            setActiveModal('skin');
          }}
          onClose={() => setWrenchTarget(null)}
        />
      )}

      {activeTrade && (
        <TradeModal
          trade={activeTrade}
          player={player}
          onUpdateOffer={handleUpdateTrade}
          onConfirmTrade={handleConfirmTrade}
          onCancelTrade={handleCancelTrade}
        />
      )}

      {itemAction && (
        <ItemActionModal
          key={`${itemAction.mode}_${itemAction.itemId}`}
          mode={itemAction.mode}
          itemId={itemAction.itemId}
          ownedCount={player.inventory[itemAction.itemId] || 0}
          onConfirm={handleDropOrTrash}
          onClose={() => setItemAction(null)}
        />
      )}

      {phase === 'PAUSED' && activeModal === 'none' && (
        <PauseModal
          worldName={world.name}
          soundEnabled={soundEnabled}
          skinColor={player.skinColor}
          wearables={player.wearables}
          onChangeColor={() => {
            setPhase('PLAYING');
            setActiveModal('skin');
          }}
          onToggleSound={handleToggleSound}
          onResume={() => setPhase('PLAYING')}
          onRespawn={handleRespawn}
          onSwitchWorld={() => {
            loadWorldList();
            setPhase('PLAYING');
            setActiveModal('worlds');
          }}
          onExitPortal={() => {
            setActiveModal('none');
            setPhase('TITLE_MENU');
          }}
        />
      )}

      {phase === 'GAME_OVER' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
          <div className="game-panel w-full max-w-sm p-6 text-center space-y-4">
            <h2 className="text-3xl font-bold text-rose-400">Knocked Out!</h2>
            <p className="text-sm text-slate-200 font-sans">
              You took too much hazard damage in <span className="font-bold text-[#f3e6b3]">{world.name}</span>.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleRespawn}
                className="w-full h-11 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white cursor-pointer"
              >
                Respawn at White Door
              </button>
              <button
                type="button"
                onClick={() => setPhase('TITLE_MENU')}
                className="game-btn w-full h-10 rounded-[3px] font-bold cursor-pointer"
              >
                Return to Portal
              </button>
            </div>
          </div>
        </div>
      )}
      {!isOnline && !offlineSandbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="game-panel w-full max-w-md p-6 text-center space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold text-rose-400">Connection Lost</h2>
            <p className="text-base font-semibold text-[#fecaca]">
              {typeof navigator !== 'undefined' && !navigator.onLine
                ? 'Oops... Please Connect Back to Your Internet to play online, or switch to Offline Sandbox!'
                : 'Your internet is on, but the live multiplayer server could not be reached. Retry or continue in Offline Sandbox!'}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                disabled={retryingOnline}
                onClick={handleRetryOnline}
                className="w-full h-11 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {retryingOnline ? 'Retrying Connection...' : 'Retry Connection'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (world) saveLocalWorld(world);
                  setOfflineSandbox(true);
                  showToast('Sandbox active — auto-connecting to multiplayer.', 'info');
                }}
                className="game-btn w-full h-10 rounded-[3px] font-bold cursor-pointer"
              >
                Play Sandbox (Auto-Syncs Online)
              </button>
              <button
                type="button"
                onClick={() => setPhase('TITLE_MENU')}
                className="game-btn w-full h-10 rounded-[3px] font-bold cursor-pointer"
              >
                Return to Account Portal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
