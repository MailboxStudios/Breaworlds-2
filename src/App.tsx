import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TitlePortal } from './components/TitlePortal';
import { GameCanvas } from './components/GameCanvas';
import { PauseModal, ShopModal, SpliceModal, WorldModal } from './components/GameModals';
import { ITEMS, SHOP_PRODUCTS } from './game/items';
import { gameAudio } from './game/audio';
import { GamePhase, PlayerProfile, RemotePlayerState, WorldData, WorldSummary } from './game/types';

const GUEST_STORAGE_KEY = 'breaworlds2_guest_profile_v1';
const AUTH_STORAGE_KEY = 'breaworlds2_auth_session_v1';

function createGuestProfile(): PlayerProfile {
  return {
    username: 'GuestBuilder',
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
    discoveredSplices: [],
    createdAt: new Date().toISOString(),
  };
}

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [activeModal, setActiveModal] = useState<'none' | 'worlds' | 'shop' | 'recipes'>('none');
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
      if (savedGuest) return JSON.parse(savedGuest);
    } catch {
      // ignore storage errors
    }
    return createGuestProfile();
  });

  const [world, setWorld] = useState<WorldData | null>(null);
  const [worldList, setWorldList] = useState<WorldSummary[]>([]);
  const [remotePlayers, setRemotePlayers] = useState<RemotePlayerState[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string>('fist');
  const [hp, setHp] = useState<number>(3);
  const [respawnCounter, setRespawnCounter] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(gameAudio.isEnabled());
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [retryingOnline, setRetryingOnline] = useState<boolean>(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'warn' | 'good' } | null>(null);

  const clientIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `bw_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`,
  );
  const missedHeartbeatsRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);
  const worldSaveTimerRef = useRef<number | null>(null);
  const profileSyncTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string, tone: 'info' | 'warn' | 'good' = 'info') => {
    setToast({ msg, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const verifyOnline = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      return false;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 4500);
    try {
      const res = await fetch('/api/health', { cache: 'no-store', signal: ctrl.signal });
      if (!res.ok) throw new Error('Offline');
      missedHeartbeatsRef.current = 0;
      setIsOnline(true);
      return true;
    } catch {
      setIsOnline(false);
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (!authToken) return;
    fetch('/api/player', {
      headers: { Authorization: `Bearer ${authToken}` },
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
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

  const handleRetryOnline = useCallback(async () => {
    setRetryingOnline(true);
    const [ok] = await Promise.all([
      verifyOnline(),
      new Promise((r) => setTimeout(r, 320)),
    ]);
    setRetryingOnline(false);
    if (ok) {
      showToast('Reconnected to Breaworlds 2!', 'good');
    } else {
      showToast('Oops... Please Connect Back to Your Internet to play very well.', 'warn');
    }
  }, [showToast, verifyOnline]);

  useEffect(() => {
    const onOnline = () => {
      verifyOnline();
    };
    const onOffline = () => {
      missedHeartbeatsRef.current = 2;
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const heartbeat = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
        return;
      }
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 4500);
      fetch('/api/health', { cache: 'no-store', signal: ctrl.signal })
        .then((r) => {
          if (r.ok) {
            missedHeartbeatsRef.current = 0;
            setIsOnline(true);
          } else {
            missedHeartbeatsRef.current += 1;
            if (missedHeartbeatsRef.current >= 2) setIsOnline(false);
          }
        })
        .catch(() => {
          missedHeartbeatsRef.current += 1;
          if (missedHeartbeatsRef.current >= 2) setIsOnline(false);
        })
        .finally(() => window.clearTimeout(timer));
    }, 10000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.clearInterval(heartbeat);
    };
  }, [verifyOnline]);

  const loadWorldList = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      return;
    }
    try {
      const res = await fetch('/api/worlds', { cache: 'no-store' });
      if (!res.ok) throw new Error('Offline');
      const data = await res.json();
      if (Array.isArray(data.worlds)) {
        setWorldList(data.worlds);
        missedHeartbeatsRef.current = 0;
        setIsOnline(true);
      }
    } catch {
      setIsOnline(false);
      showToast('Oops... Please Connect Back to Your Internet to play very well.', 'warn');
    }
  }, [showToast]);

  const enterWorld = useCallback(
    async (worldName: string) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
        showToast('Oops... Please Connect Back to Your Internet to play very well.', 'warn');
        return;
      }
      try {
        const res = await fetch(`/api/worlds/${encodeURIComponent(worldName)}`, {
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('Could not load world');
        const data = await res.json();
        missedHeartbeatsRef.current = 0;
        setIsOnline(true);
        setWorld(data.world);
        setRemotePlayers(
          Array.isArray(data.players)
            ? data.players.filter((p: RemotePlayerState) => p.id !== clientIdRef.current)
            : [],
        );
        setActiveModal('none');
        setPhase('PLAYING');
        gameAudio.playPortal();
        showToast(`Entered world ${data.world.name}`, 'info');
        loadWorldList();
      } catch {
        setIsOnline(false);
        showToast('Oops... Please Connect Back to Your Internet to play very well.', 'warn');
      }
    },
    [loadWorldList, showToast],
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
      enterWorld(startWorld);
    },
    [enterWorld],
  );

  const handleUpdateProfile = useCallback(
    (updater: (prev: PlayerProfile) => PlayerProfile) => {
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

        if (authToken) {
          if (profileSyncTimerRef.current) window.clearTimeout(profileSyncTimerRef.current);
          profileSyncTimerRef.current = window.setTimeout(() => {
            fetch('/api/player/sync', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authToken}`,
              },
              body: JSON.stringify({
                gems: next.gems,
                inventory: next.inventory,
                wearables: next.wearables,
                discoveredSplices: next.discoveredSplices,
              }),
            }).catch(() => {});
          }, 500);
        }
        return next;
      });
    },
    [authToken],
  );

  useEffect(() => {
    if (phase === 'TITLE_MENU' || !world?.name || !isOnline) {
      if (phase === 'TITLE_MENU') setRemotePlayers([]);
      return;
    }
    const worldName = world.name;
    const streamUrl = `/api/worlds/${encodeURIComponent(worldName)}/stream?clientId=${encodeURIComponent(clientIdRef.current)}`;
    const es = new EventSource(streamUrl);

    es.addEventListener('players', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        if (Array.isArray(parsed.players)) {
          setRemotePlayers(
            parsed.players.filter((p: RemotePlayerState) => p.id !== clientIdRef.current),
          );
        }
      } catch {
        // ignore malformed frame
      }
    });

    es.addEventListener('world_update', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        if (parsed?.world && parsed.world.name === worldName) {
          setWorld(parsed.world);
        }
      } catch {
        // ignore malformed frame
      }
    });

    return () => {
      es.close();
    };
  }, [phase, world?.name, isOnline]);

  const handlePositionBroadcast = useCallback(
    (x: number, y: number, facing: 1 | -1) => {
      if (!world?.name || !isOnline) return;
      fetch(`/api/worlds/${encodeURIComponent(world.name)}/presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: clientIdRef.current,
          username: player.username,
          x,
          y,
          facing,
          wearables: player.wearables,
        }),
      }).catch(() => {
        // Presence updates are best-effort; heartbeat manages offline state
      });
    },
    [world?.name, isOnline, player.username, player.wearables],
  );

  const handleWorldMutated = useCallback((mutated: WorldData) => {
    setWorld(mutated);
    if (worldSaveTimerRef.current) window.clearTimeout(worldSaveTimerRef.current);
    worldSaveTimerRef.current = window.setTimeout(() => {
      fetch(`/api/worlds/${encodeURIComponent(mutated.name)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: clientIdRef.current,
          tiles: mutated.tiles,
          bgTiles: mutated.bgTiles,
          trees: mutated.trees,
          owner: mutated.owner,
          worldLockPos: mutated.worldLockPos,
          smallLocks: mutated.smallLocks,
        }),
      })
        .then((res) => {
          if (!res.ok) setIsOnline(false);
        })
        .catch(() => {
          setIsOnline(false);
        });
    }, 450);
  }, []);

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
      handleUpdateProfile((prev) => ({
        ...prev,
        wearables: {
          ...prev.wearables,
          [slot]: prev.wearables[slot] === itemId ? null : itemId,
        },
      }));
      gameAudio.playPlace();
    },
    [handleUpdateProfile],
  );

  // Hotbar items list (Fist + blocks/seeds/locks with quantity > 0)
  const hotbarItems = useMemo(() => {
    const list: Array<{ id: string; count: number }> = [{ id: 'fist', count: 1 }];
    for (const [id, count] of Object.entries(player.inventory)) {
      if (id === 'fist' || count <= 0) continue;
      const item = ITEMS[id];
      if (!item || item.category === 'wearable') continue;
      list.push({ id, count });
    }
    return list.slice(0, 10);
  }, [player.inventory]);

  // Keep selected item valid if a stack runs out
  useEffect(() => {
    if (selectedItemId !== 'fist' && (player.inventory[selectedItemId] || 0) <= 0) {
      setSelectedItemId('fist');
    }
  }, [player.inventory, selectedItemId]);

  // Global keyboard shortcuts during play (`1-9`, `Esc`, `B`, `R`)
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
        if (activeModal !== 'none') {
          setActiveModal('none');
        } else if (phase === 'PLAYING') {
          setPhase('PAUSED');
        } else if (phase === 'PAUSED') {
          setPhase('PLAYING');
        }
        return;
      }
      if (phase === 'PLAYING' && activeModal === 'none') {
        const digit = Number(e.key);
        if (digit >= 1 && digit <= 9 && hotbarItems[digit - 1]) {
          setSelectedItemId(hotbarItems[digit - 1].id);
        } else if (e.key === '0' && hotbarItems[9]) {
          setSelectedItemId(hotbarItems[9].id);
        } else if (e.key.toLowerCase() === 'b') {
          setActiveModal('shop');
        } else if (e.key.toLowerCase() === 'r') {
          setActiveModal('recipes');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, hotbarItems, phase]);

  if (phase === 'TITLE_MENU' || !world) {
    return (
      <TitlePortal
        onStartGame={handleStartFromPortal}
        existingPlayer={authToken ? player : null}
        existingToken={authToken}
      />
    );
  }

  const isPausedOrModal = phase !== 'PLAYING' || activeModal !== 'none' || !isOnline;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#141926] select-none">
      {/* Isolated 60fps Game Viewport */}
      <GameCanvas
        world={world}
        player={player}
        selectedItemId={selectedItemId}
        paused={isPausedOrModal}
        remotePlayers={remotePlayers}
        onPositionBroadcast={handlePositionBroadcast}
        onUpdateProfile={handleUpdateProfile}
        onWorldMutated={handleWorldMutated}
        onToast={showToast}
        onHealthChange={handleHealthChange}
        onRespawnTrigger={respawnCounter}
      />

      {/* Low-Occlusion HUD Overlay (pointer-events-none wrapper, no backdrop-filter) */}
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3">
        {/* Top Row: Left Stats Cluster & Right Action Cluster */}
        <div className="flex items-start justify-between gap-3">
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
                {world.owner ? `Locked: ${world.owner}` : 'Open World'}
              </span>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-mono tabular-nums text-emerald-300">
                {remotePlayers.length + 1} online
              </span>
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
                {player.gems}
              </span>
            </div>
          </div>

          {/* Top-Right Compact Controls */}
          <div className="pointer-events-auto flex items-center gap-1.5">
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
              onClick={handleToggleSound}
              className="game-btn px-2.5 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              {soundEnabled ? '🔊' : '🔇'}
            </button>
            <button
              type="button"
              onClick={() => setPhase('PAUSED')}
              className="game-btn px-3 py-1.5 text-xs sm:text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              Pause
            </button>
          </div>
        </div>

        {/* Center-Top Floating Event Toast */}
        {toast && (
          <div className="self-center mt-2">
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
          </div>
        )}

        {/* Bottom-Center Hotbar */}
        <div className="self-center flex flex-col items-center gap-1.5">
          <div className="pointer-events-auto flex items-center gap-1.5 p-1.5 bg-[#18181d]/92 border-2 border-[#3d3e47] rounded-[3px] shadow-lg overflow-x-auto max-w-[95vw]">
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

                  {item.category === 'seed' ? (
                    <span
                      className="w-5 h-5 rounded-full border border-black/60"
                      style={{ backgroundColor: item.color }}
                    />
                  ) : item.id === 'fist' ? (
                    <span className="text-lg leading-none" aria-hidden="true">
                      ✊
                    </span>
                  ) : (
                    <span
                      className="w-5 h-5 rounded-[2px] border border-black/60"
                      style={{ backgroundColor: item.color }}
                    />
                  )}

                  {item.id !== 'fist' && (
                    <span className="absolute bottom-0.5 right-1 text-[11px] font-mono font-bold tabular-nums text-white pixel-shadow">
                      {slot.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="text-xs font-sans text-slate-200/90 pixel-shadow">
            Selected: <span className="font-semibold text-[#f3e6b3]">{ITEMS[selectedItemId]?.name}</span> · Left-Click Act · Right-Click / F Punch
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

      {phase === 'PAUSED' && activeModal === 'none' && (
        <PauseModal
          worldName={world.name}
          soundEnabled={soundEnabled}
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
              You took too much lava damage in <span className="font-bold text-[#f3e6b3]">{world.name}</span>.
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
      {!isOnline && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="game-panel w-full max-w-md p-6 text-center space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold text-rose-400">Connection Lost</h2>
            <p className="text-base font-semibold text-[#fecaca]">
              Oops... Please Connect Back to Your Internet to play very well.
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
