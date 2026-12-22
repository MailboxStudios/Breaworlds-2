import React, { useEffect, useRef, useState } from 'react';
import { findSpliceRecipe, ITEMS } from '../game/items';
import { gameAudio } from '../game/audio';
import { drawPixelCharacter } from '../game/characterSprite';
import { getBgTileCanvas, getTileCanvas } from '../game/tileRenderer';
import { drawBackWearable, drawHeadAndToolWearables, drawPixelItemIcon } from '../game/wearableRenderer';
import type { QuestTaskKind } from '../game/quests';
import {
  isCreatorMod,
  OverheadBubble,
  PlayerProfile,
  RemotePlayerState,
  WorldData,
  WorldDeltaPayload,
  WrenchTarget,
} from '../game/types';

export type ClientWorldDelta = Partial<WorldDeltaPayload> & {
  action: WorldDeltaPayload['action'];
  tx: number;
  ty: number;
};

interface GameCanvasProps {
  world: WorldData;
  player: PlayerProfile;
  selectedItemId: string;
  paused: boolean;
  remotePlayers?: RemotePlayerState[];
  chatBubbles?: Record<string, OverheadBubble>;
  playerPosRef?: React.MutableRefObject<{ x: number; y: number; facing: 1 | -1 }>;
  onPositionBroadcast?: (x: number, y: number, facing: 1 | -1, punching?: boolean) => void;
  onWrenchInspect?: (target: WrenchTarget) => void;
  onPickupWorldDrop?: (dropId: string) => void;
  onQuestEvent?: (kind: QuestTaskKind, amount?: number) => void;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onWorldMutated: (world: WorldData, delta?: ClientWorldDelta) => void;
  onToast: (msg: string, tone?: 'info' | 'warn' | 'good') => void;
  onHealthChange: (hp: number) => void;
  onRespawnTrigger?: number;
  showRadar?: boolean;
  onFpsChange?: (fps: number) => void;
}

interface DroppedEntity {
  id: number;
  kind: 'gem' | 'item';
  itemId?: string;
  gemValue: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface AmbientFlake {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
}

interface FloatingPopup {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
}

const TILE_SIZE = 36;
const GRAVITY = 1580;
const MOVE_SPEED = 275;
const JUMP_VELOCITY = -575;
const MAX_FALL_SPEED = 780;
const REACH_TILES = 4.6;

export const GameCanvas: React.FC<GameCanvasProps> = ({
  world,
  player,
  selectedItemId,
  paused,
  remotePlayers = [],
  chatBubbles = {},
  playerPosRef,
  onPositionBroadcast,
  onWrenchInspect,
  onPickupWorldDrop,
  onQuestEvent,
  onUpdateProfile,
  onWorldMutated,
  onToast,
  onHealthChange,
  onRespawnTrigger = 0,
  showRadar = true,
  onFpsChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Refs to bridge React props into the isolated 60fps loop without re-mounting
  const worldRef = useRef<WorldData>(world);
  const playerRef = useRef<PlayerProfile>(player);
  const selectedItemRef = useRef<string>(selectedItemId);
  const pausedRef = useRef<boolean>(paused);
  const remotePlayersRef = useRef<RemotePlayerState[]>(remotePlayers);
  const chatBubblesRef = useRef<Record<string, OverheadBubble>>(chatBubbles);
  const onPositionBroadcastRef = useRef(onPositionBroadcast);
  const onWrenchInspectRef = useRef(onWrenchInspect);
  const onPickupWorldDropRef = useRef(onPickupWorldDrop);
  const onQuestEventRef = useRef(onQuestEvent);
  const onUpdateProfileRef = useRef(onUpdateProfile);
  const onWorldMutatedRef = useRef(onWorldMutated);
  const onToastRef = useRef(onToast);
  const onHealthChangeRef = useRef(onHealthChange);
  const showRadarRef = useRef<boolean>(showRadar);
  const onFpsChangeRef = useRef(onFpsChange);
  const heldKeysRef = useRef<Set<string>>(new Set());
  const touchControlsRef = useRef<{ left: boolean; right: boolean; jump: boolean; punch: boolean }>({
    left: false,
    right: false,
    jump: false,
    punch: false,
  });
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(pointer: coarse)')?.matches ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    );
  });

  useEffect(() => {
    worldRef.current = world;
  }, [world]);

  useEffect(() => {
    playerRef.current = player;
  }, [player]);

  useEffect(() => {
    onQuestEventRef.current = onQuestEvent;
  }, [onQuestEvent]);

  useEffect(() => {
    onUpdateProfileRef.current = onUpdateProfile;
  }, [onUpdateProfile]);

  useEffect(() => {
    onWorldMutatedRef.current = onWorldMutated;
  }, [onWorldMutated]);

  useEffect(() => {
    onToastRef.current = onToast;
  }, [onToast]);

  useEffect(() => {
    onHealthChangeRef.current = onHealthChange;
  }, [onHealthChange]);

  useEffect(() => {
    selectedItemRef.current = selectedItemId;
  }, [selectedItemId]);

  useEffect(() => {
    showRadarRef.current = showRadar;
  }, [showRadar]);

  useEffect(() => {
    onFpsChangeRef.current = onFpsChange;
  }, [onFpsChange]);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      heldKeysRef.current.clear();
      touchControlsRef.current = { left: false, right: false, jump: false, punch: false };
      simRef.current.mouseDownLeft = false;
      simRef.current.mouseDownRight = false;
      simRef.current.clickLeftQueued = false;
      simRef.current.clickRightQueued = false;
      simRef.current.punchQueued = false;
    }
  }, [paused]);

  useEffect(() => {
    remotePlayersRef.current = remotePlayers;
  }, [remotePlayers]);

  useEffect(() => {
    chatBubblesRef.current = chatBubbles;
  }, [chatBubbles]);

  useEffect(() => {
    onPositionBroadcastRef.current = onPositionBroadcast;
  }, [onPositionBroadcast]);

  useEffect(() => {
    onWrenchInspectRef.current = onWrenchInspect;
  }, [onWrenchInspect]);

  useEffect(() => {
    onPickupWorldDropRef.current = onPickupWorldDrop;
  }, [onPickupWorldDrop]);

  // Physics & simulation state stored purely in a ref
  const simRef = useRef({
    px: world.spawnX * TILE_SIZE + 6,
    py: world.spawnY * TILE_SIZE + (TILE_SIZE - 32 - 0.5),
    vx: 0,
    vy: 0,
    w: 24,
    h: 32,
    facing: 1 as 1 | -1,
    onGround: false,
    coyoteTimer: 0,
    jumpBuffer: 0,
    airJumpsLeft: 0,
    hp: 3,
    invulnTimer: 0,
    squashX: 1,
    squashY: 1,
    walkPhase: 0,
    punchTimer: 0,
    hitstopTimer: 0,
    shakeTimer: 0,
    shakeIntensity: 0,
    camX: 0,
    camY: 0,
    mouseX: 0,
    mouseY: 0,
    mouseDownLeft: false,
    mouseDownRight: false,
    clickLeftQueued: false,
    clickRightQueued: false,
    punchQueued: false,
    actionCooldown: 0,
    damageMap: new Map<string, { hits: number; flashUntil: number }>(),
    drops: [] as DroppedEntity[],
    nextDropId: 1,
    particles: Array.from({ length: 140 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 4,
      color: '#fff',
    })) as Particle[],
    flakes: Array.from({ length: 70 }, () => ({
      x: Math.random() * 1440,
      y: Math.random() * 900,
      r: 1.5 + Math.random() * 2.5,
      speed: 25 + Math.random() * 45,
      drift: Math.random() * Math.PI * 2,
    })) as AmbientFlake[],
    popups: Array.from({ length: 40 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -38,
      life: 0,
      maxLife: 0.9,
      text: '',
      color: '#ffffff',
    })) as FloatingPopup[],
    wasInWater: false,
    worldDirty: false,
    lastSyncAt: 0,
  });

  // Reset player position when switching worlds or respawning
  useEffect(() => {
    const s = simRef.current;
    s.px = world.spawnX * TILE_SIZE + 6;
    let spawnPy = world.spawnY * TILE_SIZE + (TILE_SIZE - s.h - 0.5);
    for (let step = 0; step < 6; step++) {
      const checkRow = Math.floor(spawnPy / TILE_SIZE);
      const tileAtHead =
        checkRow >= 0 && checkRow < world.height
          ? world.tiles[checkRow * world.width + world.spawnX]
          : 'air';
      if (!tileAtHead || tileAtHead === 'air' || !ITEMS[tileAtHead]?.solid) {
        break;
      }
      spawnPy -= TILE_SIZE;
    }
    s.py = Math.max(0, spawnPy);
    s.vx = 0;
    s.vy = 0;
    s.hp = 3;
    s.invulnTimer = 0.6;
    s.drops = [];
    s.damageMap.clear();
    s.clickLeftQueued = false;
    s.clickRightQueued = false;
    s.punchQueued = false;
    onHealthChangeRef.current(3);
  }, [world.name, world.spawnX, world.spawnY, onRespawnTrigger]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) return;

    let cachedSkyGrad: CanvasGradient | null = null;
    let cachedSkyTheme = '';
    let cachedSkyHeight = 0;
    const remoteLerp = new Map<string, { x: number; y: number }>();
    const claimedDrops = new Map<string, number>();
    let lastPresenceSentAt = -2500;
    let lastSentWorld = '';
    let lastSentX = -999;
    let lastSentY = -999;
    let lastSentFacing: 1 | -1 = 1;
    let lastSentPunch = false;

    const heldKeys = heldKeysRef.current;
    let jumpJustPressed = false;
    let punchJustPressed = false;

    const spawnParticles = (
      cx: number,
      cy: number,
      color: string,
      count: number,
      speed = 160,
    ) => {
      const pool = simRef.current.particles;
      let spawned = 0;
      for (let i = 0; i < pool.length && spawned < count; i++) {
        if (!pool[i].active) {
          const angle = Math.random() * Math.PI * 2;
          const mag = speed * (0.35 + Math.random() * 0.85);
          pool[i].active = true;
          pool[i].x = cx;
          pool[i].y = cy;
          pool[i].vx = Math.cos(angle) * mag;
          pool[i].vy = Math.sin(angle) * mag - 75;
          pool[i].life = 0;
          pool[i].maxLife = 0.35 + Math.random() * 0.3;
          pool[i].size = 3 + Math.random() * 4;
          pool[i].color = color;
          spawned++;
        }
      }
    };

    const spawnDrop = (
      kind: 'gem' | 'item',
      x: number,
      y: number,
      gemValue = 1,
      itemId?: string,
    ) => {
      const s = simRef.current;
      s.drops.push({
        id: s.nextDropId++,
        kind,
        itemId,
        gemValue,
        x,
        y,
        vx: (Math.random() - 0.5) * 140,
        vy: -190 - Math.random() * 90,
        age: 0,
      });
    };

    const spawnPopup = (x: number, y: number, text: string, color = '#ffffff', maxLife = 0.95) => {
      const pool = simRef.current.popups;
      let target = pool.find((p) => !p.active);
      if (!target) {
        target = pool.reduce((oldest, cur) => (cur.life > oldest.life ? cur : oldest), pool[0]);
      }
      target.active = true;
      target.x = x;
      target.y = y;
      target.vy = -40;
      target.life = 0;
      target.maxLife = maxLife;
      target.text = text;
      target.color = color;
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(320, Math.floor(rect.width * dpr));
      canvas.height = Math.max(240, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      cachedSkyGrad = null;
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      const code = e.code;
      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (!heldKeys.has(code)) {
        if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') {
          jumpJustPressed = true;
        }
        if (code === 'KeyF') {
          punchJustPressed = true;
        }
      }
      heldKeys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      heldKeys.delete(e.code);
    };

    const onBlur = () => {
      heldKeys.clear();
      simRef.current.mouseDownLeft = false;
      simRef.current.mouseDownRight = false;
      simRef.current.clickLeftQueued = false;
      simRef.current.clickRightQueued = false;
      simRef.current.punchQueued = false;
    };

    const updateMousePos = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      simRef.current.mouseX = e.clientX - rect.left;
      simRef.current.mouseY = e.clientY - rect.top;
    };

    const onMouseDown = (e: MouseEvent) => {
      updateMousePos(e);
      if (e.button === 0) {
        simRef.current.mouseDownLeft = true;
        simRef.current.clickLeftQueued = true;
      }
      if (e.button === 2) {
        simRef.current.mouseDownRight = true;
        simRef.current.clickRightQueued = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) simRef.current.mouseDownLeft = false;
      if (e.button === 2) simRef.current.mouseDownRight = false;
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const updateTouchPos = (e: TouchEvent) => {
      const t = e.touches[0] || e.changedTouches[0];
      if (!t) return;
      const rect = canvas.getBoundingClientRect();
      simRef.current.mouseX = t.clientX - rect.left;
      simRef.current.mouseY = t.clientY - rect.top;
    };

    const onTouchStart = (e: TouchEvent) => {
      setShowTouchControls(true);
      if (pausedRef.current) return;
      e.preventDefault();
      updateTouchPos(e);
      simRef.current.mouseDownLeft = true;
      simRef.current.clickLeftQueued = true;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (pausedRef.current) return;
      e.preventDefault();
      updateTouchPos(e);
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        simRef.current.mouseDownLeft = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('mousemove', updateMousePos);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd);
    canvas.addEventListener('touchcancel', onTouchEnd);

    const isSolidAt = (w: WorldData, tx: number, ty: number): boolean => {
      if (tx < 0 || ty < 0 || tx >= w.width || ty >= w.height) return true;
      const tileId = w.tiles[ty * w.width + tx];
      if (!tileId || tileId === 'air') return false;
      return Boolean(ITEMS[tileId]?.solid);
    };

    const canEditTile = (w: WorldData, tx: number, ty: number, username: string, clanId?: string | null): boolean => {
      const lowUser = username.toLowerCase();
      const lowClan = clanId ? clanId.toLowerCase() : '';
      if (
        w.owner &&
        w.owner.toLowerCase() !== lowUser &&
        !(w.worldAccess || []).some((n) => n.toLowerCase() === lowUser) &&
        !(lowClan && (w.worldClanAccess || []).some((cid) => cid.toLowerCase() === lowClan))
      ) {
        return false;
      }
      for (const lock of w.smallLocks) {
        const radius = lock.radius ?? 4;
        if (
          lock.owner.toLowerCase() !== lowUser &&
          !(lock.access || []).some((n) => n.toLowerCase() === lowUser) &&
          !(lowClan && (lock.clanAccess || []).some((cid) => cid.toLowerCase() === lowClan)) &&
          Math.abs(lock.x - tx) <= radius &&
          Math.abs(lock.y - ty) <= radius
        ) {
          return false;
        }
      }
      return true;
    };

    const persistWorldSoon = (w: WorldData, delta?: ClientWorldDelta) => {
      simRef.current.worldDirty = true;
      onWorldMutatedRef.current(
        {
          ...w,
          tiles: [...w.tiles],
          bgTiles: [...w.bgTiles],
          trees: w.trees.map((t) => ({ ...t })),
          smallLocks: w.smallLocks.map((l) => ({ ...l })),
          vendingMachines: w.vendingMachines ? { ...w.vendingMachines } : undefined,
          signs: w.signs ? { ...w.signs } : undefined,
        },
        delta,
      );
    };

    const handleTileAction = (tx: number, ty: number, forcePunch: boolean, freshLeftClick = false) => {
      const w = worldRef.current;
      const p = playerRef.current;
      const s = simRef.current;

      if (tx < 0 || ty < 0 || tx >= w.width || ty >= w.height) return;

      const activeId = forcePunch ? 'fist' : selectedItemRef.current;
      const idx = ty * w.width + tx;
      const tileId = w.tiles[idx];
      const existingTreeIdx = w.trees.findIndex((t) => t.x === tx && t.y === ty);
      const existingTree = existingTreeIdx >= 0 ? w.trees[existingTreeIdx] : null;
      const isAreaLockTile =
        tileId === 'small_lock' ||
        tileId === 'medium_lock' ||
        tileId === 'huge_lock' ||
        tileId === 'vending_lock';

      // Direct click on another player (any tool on air/locked world, or always with Fist/Wrench)
      if (!forcePunch && (activeId === 'wrench' || freshLeftClick)) {
        const worldMouseX = s.mouseX + s.camX;
        const worldMouseY = s.mouseY + s.camY;
        const canEditHover = canEditTile(w, tx, ty, p.username, p.clanId);
        const allowPlayerClick =
          activeId === 'wrench' ||
          activeId === 'fist' ||
          !canEditHover ||
          (tileId === 'air' && !existingTree && !isAreaLockTile);

        if (allowPlayerClick) {
          for (const rp of remotePlayersRef.current) {
            if (Math.hypot(worldMouseX - (rp.x + s.w / 2), worldMouseY - (rp.y + s.h / 2)) <= 28) {
              s.mouseDownLeft = false;
              s.clickLeftQueued = false;
              onWrenchInspectRef.current?.({
                kind: 'player',
                username: rp.username,
                clanTag: rp.clanTag || null,
                skinColor: rp.skinColor,
                isSelf: false,
                wearables: rp.wearables,
              });
              return;
            }
          }
        }
      }

      // 0. WRENCH INSPECTION & INTERACTIVE CONFIG
      if (activeId === 'wrench' && !forcePunch) {
        s.mouseDownLeft = false;
        const worldMouseX = s.mouseX + s.camX;
        const worldMouseY = s.mouseY + s.camY;

        if (Math.hypot(worldMouseX - (s.px + s.w / 2), worldMouseY - (s.py + s.h / 2)) <= 28) {
          onWrenchInspectRef.current?.({
            kind: 'player',
            username: p.username,
            clanTag: p.clanTag || null,
            skinColor: p.skinColor,
            isSelf: true,
            wearables: p.wearables,
          });
          return;
        }
        if (tileId === 'world_lock' || tileId === 'titanium_lock') {
          onWrenchInspectRef.current?.({
            kind: 'world_lock',
            tx,
            ty,
            lockId: tileId,
            owner: w.owner,
            access: w.worldAccess || [],
            clanAccess: w.worldClanAccess || [],
          });
          return;
        }
        if (isAreaLockTile) {
          const lock = w.smallLocks.find((l) => l.x === tx && l.y === ty);
          onWrenchInspectRef.current?.({
            kind: 'small_lock',
            tx,
            ty,
            lockId: lock?.lockId || tileId,
            radius: lock?.radius ?? ITEMS[tileId]?.lockRadius ?? 4,
            owner: lock?.owner || 'Unknown',
            access: lock?.access || [],
            clanAccess: lock?.clanAccess || [],
          });
          return;
        }
        if (tileId === 'vending_machine') {
          const vend = w.vendingMachines?.[`${tx},${ty}`];
          onWrenchInspectRef.current?.({
            kind: 'vending',
            tx,
            ty,
            tileId,
            owner: vend?.owner || w.owner || p.username,
          });
          return;
        }
        if (tileId === 'sign_block') {
          onWrenchInspectRef.current?.({
            kind: 'sign',
            tx,
            ty,
            text: w.signs?.[`${tx},${ty}`] || '',
          });
          return;
        }
        if (existingTree) {
          onWrenchInspectRef.current?.({
            kind: 'tree',
            tx,
            ty,
            seedId: existingTree.seedId,
            plantedAt: existingTree.plantedAt,
            growDurationMs: existingTree.growDurationMs,
          });
          return;
        }
        const lowUser = p.username.toLowerCase();
        const lowClan = p.clanId ? p.clanId.toLowerCase() : '';
        if (
          w.invisibleLock &&
          ((w.owner && w.owner.toLowerCase() === lowUser) ||
            (w.worldAccess || []).some((n) => n.toLowerCase() === lowUser) ||
            (lowClan && (w.worldClanAccess || []).some((cid) => cid.toLowerCase() === lowClan)) ||
            isCreatorMod(p.username)) &&
          (!tileId || tileId === 'air' || tileId === 'white_door')
        ) {
          onWrenchInspectRef.current?.({
            kind: 'world_lock',
            tx,
            ty,
            lockId: 'world_lock',
            owner: w.owner,
            access: w.worldAccess || [],
            clanAccess: w.worldClanAccess || [],
          });
          return;
        }
        if (tileId && tileId !== 'air') {
          onWrenchInspectRef.current?.({
            kind: 'tile',
            tx,
            ty,
            tileId,
          });
        }
        return;
      }

      const playerCenterX = (s.px + s.w / 2) / TILE_SIZE;
      const playerCenterY = (s.py + s.h / 2) / TILE_SIZE;
      const dist = Math.hypot(tx + 0.5 - playerCenterX, ty + 0.5 - playerCenterY);
      if (dist > REACH_TILES) {
        return;
      }

      const activeItem = ITEMS[activeId] || ITEMS.fist;

      // Visitors can interact with Vending Machines, Vending Locks & Signs even in locked worlds!
      const canEdit = canEditTile(w, tx, ty, p.username, p.clanId);
      if (!canEdit && (tileId === 'vending_machine' || tileId === 'vending_lock')) {
        s.mouseDownLeft = false;
        s.clickLeftQueued = false;
        s.clickRightQueued = false;
        const lockOwner = w.smallLocks.find((l) => l.x === tx && l.y === ty)?.owner;
        const vendOwner = w.vendingMachines?.[`${tx},${ty}`]?.owner || lockOwner || w.owner || 'Shopkeeper';
        onWrenchInspectRef.current?.({
          kind: 'vending',
          tx,
          ty,
          tileId,
          owner: vendOwner,
        });
        return;
      }
      if (!canEdit && tileId === 'sign_block') {
        s.mouseDownLeft = false;
        onWrenchInspectRef.current?.({
          kind: 'sign',
          tx,
          ty,
          text: w.signs?.[`${tx},${ty}`] || '',
        });
        return;
      }

      if (!canEdit) {
        s.shakeTimer = 0.14;
        s.shakeIntensity = 3;
        gameAudio.playPunch();
        onToastRef.current(
          w.invisibleLock
            ? "Protected by an Invisible Lock! Wait... this world IS locked!"
            : w.owner && w.owner.toLowerCase() !== p.username.toLowerCase()
            ? `World locked by ${w.owner}. Visit another open world to build!`
            : 'That area is protected by a Lock.',
          'warn',
        );
        return;
      }

      s.punchTimer = 0.16;
      s.facing = tx + 0.5 >= playerCenterX ? 1 : -1;

      // 1. PUNCH / HARVEST / BREAK
      if (activeItem.category === 'tool' || forcePunch) {
        if (existingTree) {
          const now = Date.now();
          const ready = now - existingTree.plantedAt >= existingTree.growDurationMs;
          const seedItem = ITEMS[existingTree.seedId];
          w.trees.splice(existingTreeIdx, 1);

          if (ready && seedItem) {
            const yieldBlock = seedItem.blockYield || 'dirt_block';
            const yieldCount = existingTree.seedId === 'gem_seed' ? 2 : 3 + Math.floor(Math.random() * 2);
            const bonusSeeds = Math.random() < 0.65 ? 2 : 1;
            const gemDrop = existingTree.seedId === 'gem_seed' ? 18 : 2 + seedItem.rarity * 2;

            spawnDrop('gem', (tx + 0.5) * TILE_SIZE, (ty + 0.4) * TILE_SIZE, gemDrop);
            for (let k = 0; k < yieldCount; k++) {
              spawnDrop('item', (tx + 0.5) * TILE_SIZE, (ty + 0.4) * TILE_SIZE, 0, yieldBlock);
            }
            for (let k = 0; k < bonusSeeds; k++) {
              spawnDrop('item', (tx + 0.5) * TILE_SIZE, (ty + 0.4) * TILE_SIZE, 0, existingTree.seedId);
            }
            spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, seedItem.accentColor, 16, 190);
            spawnPopup((tx + 0.5) * TILE_SIZE, ty * TILE_SIZE, 'HARVESTED!', '#4ade80', 0.9);
            gameAudio.playBreak();
            onQuestEventRef.current?.('harvest_trees', 1);
            onToastRef.current(`Harvested ${seedItem.name} Tree!`, 'good');
          } else {
            spawnDrop('item', (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, 0, existingTree.seedId);
            spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, '#4ade80', 8, 120);
            gameAudio.playPunch();
          }
          persistWorldSoon(w, { action: 'harvest_tree', tx, ty });
          return;
        }

        if (!tileId || tileId === 'air' || tileId === 'white_door' || tileId === 'bedrock') {
          if (tileId === 'bedrock' || tileId === 'white_door') {
            gameAudio.playPunch();
            spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, '#94a3b8', 5, 80);
          }
          return;
        }

        const blockItem = ITEMS[tileId];
        if (!blockItem) return;

        // Prevent breaking Vending Machine / Vending Lock while it still holds stock or uncollected locks!
        const vendData = w.vendingMachines?.[`${tx},${ty}`];
        if (
          (tileId === 'vending_machine' || tileId === 'vending_lock') &&
          vendData &&
          ((vendData.stock || 0) > 0 ||
            (vendData.earnedWorldLocks || 0) > 0 ||
            (vendData.earnedTitaniumLocks || 0) > 0)
        ) {
          onToastRef.current(
            'Withdraw items and collect earned locks with your Wrench before breaking it!',
            'warn',
          );
          return;
        }

        const key = `${tx},${ty}`;
        const prev = s.damageMap.get(key) || { hits: 0, flashUntil: 0 };
        const toolItem = p.wearables.tool ? ITEMS[p.wearables.tool] : null;
        const power = toolItem?.breakPower || 1;
        const nextHits = prev.hits + power;
        const now = performance.now();

        if (nextHits >= blockItem.hardness) {
          s.damageMap.delete(key);
          w.tiles[idx] = 'air';

          if (tileId === 'world_lock' || tileId === 'titanium_lock') {
            w.owner = null;
            w.worldLockPos = null;
            w.worldLockId = null;
            w.worldAccess = [];
            w.worldClanAccess = [];
          } else if (isAreaLockTile) {
            w.smallLocks = w.smallLocks.filter((l) => !(l.x === tx && l.y === ty));
          }
          if (tileId === 'vending_machine' || tileId === 'vending_lock') {
            if (w.vendingMachines) delete w.vendingMachines[key];
          }
          if (tileId === 'sign_block' && w.signs) {
            delete w.signs[key];
          }

          spawnDrop('item', (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, 0, tileId);
          if (blockItem.seedId && Math.random() < 0.48) {
            spawnDrop('item', (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, 0, blockItem.seedId);
          }
          const isChest = tileId === 'chest_block';
          const gemChance =
            isChest || tileId === 'diamond_block' || tileId === 'gold_block' || tileId === 'emerald_block'
              ? 1
              : tileId === 'rock_block' || tileId === 'obsidian_block'
              ? 0.55
              : 0.34;
          if (isChest) {
            const chestGems = 16 + Math.floor(Math.random() * 9);
            for (let gBurst = 0; gBurst < 3; gBurst++) {
              spawnDrop(
                'gem',
                (tx + 0.5) * TILE_SIZE + (gBurst - 1) * 7,
                (ty + 0.45) * TILE_SIZE,
                Math.max(2, Math.floor(chestGems / 3)),
              );
            }
            const treasureSeeds = ['gold_seed', 'emerald_seed', 'diamond_seed', 'neon_seed', 'rainbow_seed'];
            const bonusSeed = treasureSeeds[Math.floor(Math.random() * treasureSeeds.length)];
            if (ITEMS[bonusSeed]) {
              spawnDrop('item', (tx + 0.5) * TILE_SIZE, (ty + 0.4) * TILE_SIZE, 0, bonusSeed);
            }
            s.hitstopTimer = 0.05;
            s.shakeTimer = 0.2;
            s.shakeIntensity = 5;
            spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, '#facc15', 24, 210);
            spawnPopup((tx + 0.5) * TILE_SIZE, ty * TILE_SIZE, 'TREASURE!', '#facc15', 1.15);
            gameAudio.playTreasure();
          } else {
            if (Math.random() < gemChance) {
              const gemAmt =
                tileId === 'diamond_block'
                  ? 14
                  : tileId === 'gold_block' || tileId === 'emerald_block'
                  ? 8
                  : tileId === 'ice_block'
                  ? 3
                  : tileId === 'rock_block'
                  ? 2
                  : 1;
              spawnDrop('gem', (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, gemAmt);
            }

            if (tileId === 'gold_block' || tileId === 'diamond_block' || tileId === 'world_lock' || tileId === 'titanium_lock') {
              s.hitstopTimer = 0.04;
              s.shakeTimer = 0.16;
              s.shakeIntensity = 4;
            }
            spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, blockItem.color, 14, 175);
            gameAudio.playBreak();
          }
          onQuestEventRef.current?.('break_blocks', 1);
          persistWorldSoon(w, { action: 'break_tile', tx, ty });
        } else {
          s.damageMap.set(key, { hits: nextHits, flashUntil: now + 90 });
          spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, blockItem.accentColor, 5, 95);
          gameAudio.playPunch();
        }
        return;
      }

      // 2. PLANT OR SPLICE SEEDS
      if (activeItem.category === 'seed') {
        const count = p.inventory[activeItem.id] || 0;
        if (count <= 0) return;

        if (existingTree) {
          if (existingTree.seedId === activeItem.id) {
            onToastRef.current('Plant a different seed to splice!', 'info');
            return;
          }
          const recipe = findSpliceRecipe(existingTree.seedId, activeItem.id);
          if (!recipe) {
            onToastRef.current(
              `${ITEMS[existingTree.seedId]?.name || 'Seed'} + ${activeItem.name} cannot splice. Check Recipes!`,
              'warn',
            );
            return;
          }
          const resultSeed = ITEMS[recipe.resultSeed];
          existingTree.seedId = recipe.resultSeed;
          existingTree.plantedAt = Date.now();
          existingTree.growDurationMs = resultSeed?.growDurationMs || 9000;

          onUpdateProfileRef.current((prev) => {
            const nextInv = { ...prev.inventory };
            nextInv[activeItem.id] = Math.max(0, (nextInv[activeItem.id] || 0) - 1);
            const nextDiscovered = prev.discoveredSplices.includes(recipe.id)
              ? prev.discoveredSplices
              : [...prev.discoveredSplices, recipe.id];
            return {
              ...prev,
              gems: prev.gems + recipe.bonusGems,
              inventory: nextInv,
              discoveredSplices: nextDiscovered,
            };
          });

          spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, '#facc15', 22, 210);
          spawnPopup((tx + 0.5) * TILE_SIZE, ty * TILE_SIZE, `SPLICED! +${recipe.bonusGems}`, '#fde047', 1.15);
          s.hitstopTimer = 0.045;
          s.shakeTimer = 0.16;
          s.shakeIntensity = 3.5;
          gameAudio.playSplice();
          onQuestEventRef.current?.('splice_seeds', 1);
          onToastRef.current(`Spliced ${resultSeed?.name}! +${recipe.bonusGems} Gems`, 'good');
          persistWorldSoon(w, {
            action: 'splice_tree',
            tx,
            ty,
            tree: { ...existingTree },
          });
          return;
        }

        if (tileId === 'air' && ty + 1 < w.height && isSolidAt(w, tx, ty + 1)) {
          const planted = {
            x: tx,
            y: ty,
            seedId: activeItem.id,
            plantedAt: Date.now(),
            growDurationMs: activeItem.growDurationMs || 6000,
          };
          w.trees.push(planted);
          onUpdateProfileRef.current((prev) => ({
            ...prev,
            inventory: {
              ...prev.inventory,
              [activeItem.id]: Math.max(0, (prev.inventory[activeItem.id] || 0) - 1),
            },
          }));
          spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.8) * TILE_SIZE, '#4ade80', 9, 110);
          gameAudio.playPlant();
          onQuestEventRef.current?.('plant_seeds', 1);
          persistWorldSoon(w, {
            action: 'plant_tree',
            tx,
            ty,
            tree: planted,
          });
        } else {
          onToastRef.current('Plant seeds on open air above a solid block.', 'info');
        }
        return;
      }

      // 3. PLACE BLOCKS, LOCKS, OR VENDING MACHINES
      if (activeItem.category === 'block' || activeItem.category === 'lock' || activeItem.category === 'vending') {
        const count = p.inventory[activeItem.id] || 0;
        if (count <= 0 || tileId !== 'air' || existingTree) return;

        const tileRect = {
          x: tx * TILE_SIZE,
          y: ty * TILE_SIZE,
          w: TILE_SIZE,
          h: TILE_SIZE,
        };
        const overlapsPlayer =
          s.px < tileRect.x + tileRect.w &&
          s.px + s.w > tileRect.x &&
          s.py < tileRect.y + tileRect.h &&
          s.py + s.h > tileRect.y;
        if (activeItem.solid && overlapsPlayer) return;

        if (activeItem.id === 'world_lock' || activeItem.id === 'titanium_lock') {
          if (w.worldLockPos || w.invisibleLock) {
            onToastRef.current('This world already has a World Lock!', 'warn');
            return;
          }
          w.owner = p.username;
          w.worldLockPos = { x: tx, y: ty };
          w.worldLockId = activeItem.id;
          w.worldAccess = [];
          w.worldClanAccess = [];
          gameAudio.playLock();
          onToastRef.current(`World "${w.name}" claimed with ${activeItem.name}!`, 'good');
        } else if (activeItem.category === 'lock') {
          const lowUser = p.username.toLowerCase();
          const lowClan = p.clanId ? p.clanId.toLowerCase() : '';
          const newRadius = activeItem.lockRadius ?? 4;
          const overlapsOtherLock = w.smallLocks.some((l) => {
            if (
              l.owner.toLowerCase() === lowUser ||
              (l.access || []).some((n) => n.toLowerCase() === lowUser) ||
              (lowClan && (l.clanAccess || []).some((cid) => cid.toLowerCase() === lowClan))
            ) {
              return false;
            }
            const otherR = l.radius ?? 4;
            return Math.abs(l.x - tx) <= newRadius + otherR && Math.abs(l.y - ty) <= newRadius + otherR;
          });
          if (overlapsOtherLock) {
            onToastRef.current('Too close to another builder’s Lock!', 'warn');
            return;
          }
          w.smallLocks.push({
            x: tx,
            y: ty,
            owner: p.username,
            lockId: activeItem.id,
            radius: newRadius,
          });
          if (activeItem.id === 'vending_lock') {
            if (!w.vendingMachines) w.vendingMachines = {};
            w.vendingMachines[`${tx},${ty}`] = {
              owner: p.username,
              itemId: null,
              stock: 0,
              currency: 'world_lock',
              priceLocks: 1,
              earnedWorldLocks: 0,
              earnedTitaniumLocks: 0,
            };
          }
          gameAudio.playLock();
          const span = newRadius * 2 + 1;
          onToastRef.current(`${activeItem.name} placed! ${span}x${span} area protected.`, 'good');
        } else if (activeItem.id === 'vending_machine') {
          if (!w.vendingMachines) w.vendingMachines = {};
          w.vendingMachines[`${tx},${ty}`] = {
            owner: p.username,
            itemId: null,
            stock: 0,
            currency: 'world_lock',
            priceLocks: 1,
            earnedWorldLocks: 0,
            earnedTitaniumLocks: 0,
          };
          gameAudio.playLock();
          onToastRef.current('Vending Machine placed! Use Wrench to stock items & set price.', 'good');
        } else {
          gameAudio.playPlace();
        }

        w.tiles[idx] = activeItem.id;
        onUpdateProfileRef.current((prev) => ({
          ...prev,
          inventory: {
            ...prev.inventory,
            [activeItem.id]: Math.max(0, (prev.inventory[activeItem.id] || 0) - 1),
          },
        }));
        spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, activeItem.color, 7, 100);
        onQuestEventRef.current?.('place_blocks', 1);
        persistWorldSoon(w, { action: 'set_tile', tx, ty, tileId: activeItem.id });
      }
    };

    let rafId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsAccum = 0;
    let lastReportedFps = -1;

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      if (rawDt > 0 && rawDt < 1) {
        fpsFrames++;
        fpsAccum += rawDt;
        if (fpsAccum >= 0.4) {
          const measuredFps = Math.max(1, Math.min(240, Math.round(fpsFrames / fpsAccum)));
          fpsFrames = 0;
          fpsAccum = 0;
          if (measuredFps !== lastReportedFps) {
            lastReportedFps = measuredFps;
            onFpsChangeRef.current?.(measuredFps);
          }
        }
      }

      const s = simRef.current;
      const w = worldRef.current;
      const p = playerRef.current;

      const viewW = canvas.clientWidth;
      const viewH = canvas.clientHeight;

      if (!pausedRef.current) {
        // Hitstop pause
        if (s.hitstopTimer > 0) {
          s.hitstopTimer = Math.max(0, s.hitstopTimer - dt);
        } else {
          // Continuous held inputs (keyboard + Android touch pad)
          const tc = touchControlsRef.current;
          const moveLeft = heldKeys.has('KeyA') || heldKeys.has('ArrowLeft') || tc.left;
          const moveRight = heldKeys.has('KeyD') || heldKeys.has('ArrowRight') || tc.right;
          const moveDir = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

          if (moveDir !== 0) {
            s.vx = moveDir * MOVE_SPEED;
            s.facing = moveDir > 0 ? 1 : -1;
            if (s.onGround) {
              s.walkPhase += dt * 14;
            }
          } else {
            s.vx *= Math.pow(0.001, dt);
            if (Math.abs(s.vx) < 8) s.vx = 0;
          }

          const wingItem = p.wearables.wings ? ITEMS[p.wearables.wings] : null;
          const maxAirJumps = wingItem?.extraJumps || 0;
          const isJetpack = wingItem?.wingStyle === 'jetpack';
          const cxMid = Math.floor((s.px + s.w / 2) / TILE_SIZE);
          const cyMid = Math.floor((s.py + s.h * 0.55) / TILE_SIZE);
          const inWater = w.tiles[cyMid * w.width + cxMid] === 'water_block';
          if (inWater && !s.wasInWater) {
            gameAudio.playSplash();
            spawnParticles(s.px + s.w / 2, s.py + s.h * 0.7, '#7dd3fc', 10, 125);
          }
          s.wasInWater = inWater;

          // Coyote time & jump buffer
          if (s.onGround || inWater) {
            s.coyoteTimer = 0.11;
            s.airJumpsLeft = maxAirJumps;
          } else {
            s.coyoteTimer = Math.max(0, s.coyoteTimer - dt);
          }

          if (jumpJustPressed) {
            s.jumpBuffer = 0.12;
            jumpJustPressed = false;
          } else {
            s.jumpBuffer = Math.max(0, s.jumpBuffer - dt);
          }

          if (s.jumpBuffer > 0) {
            if (s.coyoteTimer > 0) {
              s.vy = inWater ? JUMP_VELOCITY * 0.65 : JUMP_VELOCITY;
              s.onGround = false;
              s.coyoteTimer = 0;
              s.jumpBuffer = 0;
              s.squashX = 0.8;
              s.squashY = 1.24;
              gameAudio.playJump(false);
              spawnParticles(s.px + s.w / 2, s.py + s.h, inWater ? '#7dd3fc' : '#e2eef8', 5, 70);
            } else if (s.airJumpsLeft > 0) {
              s.vy = JUMP_VELOCITY * 0.9;
              s.airJumpsLeft -= 1;
              s.jumpBuffer = 0;
              s.squashX = 0.82;
              s.squashY = 1.2;
              gameAudio.playJump(true);
              spawnParticles(
                s.px + s.w / 2,
                s.py + s.h * 0.6,
                wingItem?.accentColor || '#bae6fd',
                9,
                110,
              );
            }
          }

          const holdingJump =
            heldKeys.has('Space') ||
            heldKeys.has('KeyW') ||
            heldKeys.has('ArrowUp') ||
            touchControlsRef.current.jump;
          const holdingDown = heldKeys.has('KeyS') || heldKeys.has('ArrowDown');

          if (isJetpack && holdingJump && !s.onGround && wingItem?.jetpackPower) {
            const thrust = wingItem.jetpackPower;
            s.vy = Math.max(-thrust, s.vy - thrust * 3.1 * dt);
            if (Math.random() < 0.7) {
              spawnParticles(
                s.px + s.w / 2 - s.facing * 5,
                s.py + s.h * 0.75,
                wingItem.accentColor || '#fb923c',
                2,
                110,
              );
            }
          }

          const gravityScale = inWater
            ? 0.34
            : wingItem?.wingStyle === 'wings' && holdingJump && s.vy > 0
            ? 0.3
            : 1;

          s.vy = Math.min(inWater ? 260 : MAX_FALL_SPEED, s.vy + GRAVITY * gravityScale * dt);

          // Horizontal move + tile collision
          s.px += s.vx * dt;
          if (s.px < 0) {
            s.px = 0;
            s.vx = 0;
          }
          if (s.px + s.w > w.width * TILE_SIZE) {
            s.px = w.width * TILE_SIZE - s.w;
            s.vx = 0;
          }

          const topTile = Math.floor((s.py + 2) / TILE_SIZE);
          const bottomTile = Math.floor((s.py + s.h - 2) / TILE_SIZE);
          if (s.vx > 0) {
            const rightTile = Math.floor((s.px + s.w) / TILE_SIZE);
            for (let ty = topTile; ty <= bottomTile; ty++) {
              if (isSolidAt(w, rightTile, ty)) {
                s.px = rightTile * TILE_SIZE - s.w - 0.01;
                s.vx = 0;
                break;
              }
            }
          } else if (s.vx < 0) {
            const leftTile = Math.floor(s.px / TILE_SIZE);
            for (let ty = topTile; ty <= bottomTile; ty++) {
              if (isSolidAt(w, leftTile, ty)) {
                s.px = (leftTile + 1) * TILE_SIZE + 0.01;
                s.vx = 0;
                break;
              }
            }
          }

          // Vertical move + tile collision (with one-way wood_platform & bounce pad)
          const prevGround = s.onGround;
          const prevBottom = s.py + s.h;
          s.onGround = false;
          s.py += s.vy * dt;
          const leftCol = Math.floor((s.px + 2) / TILE_SIZE);
          const rightCol = Math.floor((s.px + s.w - 2) / TILE_SIZE);
          if (s.vy >= 0) {
            const footTile = Math.floor((s.py + s.h) / TILE_SIZE);
            for (let tx = leftCol; tx <= rightCol; tx++) {
              const landTileId =
                tx >= 0 && footTile >= 0 && tx < w.width && footTile < w.height
                  ? w.tiles[footTile * w.width + tx]
                  : 'bedrock';
              const isOneWayLand =
                landTileId === 'wood_platform' &&
                !holdingDown &&
                prevBottom <= footTile * TILE_SIZE + 8;

              if (isSolidAt(w, tx, footTile) || isOneWayLand) {
                s.py = footTile * TILE_SIZE - s.h - 0.01;
                if (landTileId === 'bouncy_shroom') {
                  s.vy = -820;
                  s.onGround = false;
                  s.airJumpsLeft = maxAirJumps;
                  s.squashX = 0.72;
                  s.squashY = 1.32;
                  gameAudio.playBounce();
                  spawnParticles(s.px + s.w / 2, s.py + s.h, '#f0abfc', 14, 175);
                  spawnPopup(s.px + s.w / 2, s.py - 8, 'BOING!', '#f0abfc', 0.75);
                  break;
                }
                if (!prevGround && s.vy > 260) {
                  s.squashX = 1.24;
                  s.squashY = 0.78;
                }
                s.vy = 0;
                s.onGround = true;
                break;
              }
            }
          } else {
            const headTile = Math.floor(s.py / TILE_SIZE);
            for (let tx = leftCol; tx <= rightCol; tx++) {
              if (isSolidAt(w, tx, headTile)) {
                s.py = (headTile + 1) * TILE_SIZE + 0.01;
                s.vy = 0;
                break;
              }
            }
          }

          // Hazard (Lava / Spikes) collision check
          s.invulnTimer = Math.max(0, s.invulnTimer - dt);
          if (s.invulnTimer <= 0) {
            const cxTile = Math.floor((s.px + s.w / 2) / TILE_SIZE);
            const cyTile = Math.floor((s.py + s.h * 0.7) / TILE_SIZE);
            const overlapTile =
              cxTile >= 0 && cyTile >= 0 && cxTile < w.width && cyTile < w.height
                ? w.tiles[cyTile * w.width + cxTile]
                : 'air';
            if (ITEMS[overlapTile]?.hazard) {
              s.hp = Math.max(0, s.hp - 1);
              s.invulnTimer = 1.1;
              s.vy = -420;
              s.hitstopTimer = 0.055;
              s.shakeTimer = 0.28;
              s.shakeIntensity = 7;
              spawnParticles(s.px + s.w / 2, s.py + s.h / 2, '#fb923c', 18, 220);
              gameAudio.playHurt();
              onHealthChangeRef.current(s.hp);
              if (s.hp <= 0) {
                onToastRef.current(
                  `Ouch! You hit ${ITEMS[overlapTile]?.name || 'a hazard'} and were knocked out.`,
                  'warn',
                );
              }
            }
          }

          // Squash & stretch recovery
          s.squashX += (1 - s.squashX) * Math.min(1, dt * 14);
          s.squashY += (1 - s.squashY) * Math.min(1, dt * 14);
          s.punchTimer = Math.max(0, s.punchTimer - dt);
          s.actionCooldown = Math.max(0, s.actionCooldown - dt);

          // Handle mouse/keyboard/touch punch or place (never drops fast clicks/taps)
          const touchPunching = touchControlsRef.current.punch;
          const anyActionRequested =
            s.mouseDownLeft ||
            s.mouseDownRight ||
            s.clickLeftQueued ||
            s.clickRightQueued ||
            punchJustPressed ||
            s.punchQueued ||
            touchPunching;
          if (s.actionCooldown <= 0 && anyActionRequested) {
            const doDirectionalPunch = punchJustPressed || s.punchQueued || touchPunching;
            const forceRightPunch = s.mouseDownRight || s.clickRightQueued;
            const wasFreshLeftClick = s.clickLeftQueued && !forceRightPunch;
            punchJustPressed = false;
            s.punchQueued = false;
            s.clickLeftQueued = false;
            s.clickRightQueued = false;

            if (doDirectionalPunch) {
              const targetX = Math.floor((s.px + s.w / 2 + s.facing * TILE_SIZE) / TILE_SIZE);
              const targetY = Math.floor((s.py + s.h / 2) / TILE_SIZE);
              handleTileAction(targetX, targetY, true, false);
            } else {
              const worldMouseX = s.mouseX + s.camX;
              const worldMouseY = s.mouseY + s.camY;
              const tx = Math.floor(worldMouseX / TILE_SIZE);
              const ty = Math.floor(worldMouseY / TILE_SIZE);
              handleTileAction(tx, ty, forceRightPunch, wasFreshLeftClick);
            }
            s.actionCooldown = 0.16;
          }

          // Update dropped items & gems
          const playerMidX = s.px + s.w / 2;
          const playerMidY = s.py + s.h / 2;
          for (let i = s.drops.length - 1; i >= 0; i--) {
            const d = s.drops[i];
            d.age += dt;
            d.vy = Math.min(480, d.vy + 900 * dt);
            const prevDx = d.x;
            d.x = Math.max(12, Math.min(w.width * TILE_SIZE - 12, d.x + d.vx * dt));
            const sideTx = Math.floor(d.x / TILE_SIZE);
            const sideTy = Math.floor(d.y / TILE_SIZE);
            if (isSolidAt(w, sideTx, sideTy)) {
              d.x = prevDx;
              d.vx = 0;
            }
            d.y += d.vy * dt;
            d.vx *= Math.pow(0.05, dt);

            const dtx = Math.floor(d.x / TILE_SIZE);
            const dty = Math.floor((d.y + 8) / TILE_SIZE);
            if (isSolidAt(w, dtx, dty)) {
              d.y = dty * TILE_SIZE - 8;
              d.vy = 0;
            }

            // Magnetize & collect
            const dx = playerMidX - d.x;
            const dy = playerMidY - d.y;
            const dist = Math.hypot(dx, dy);
            if (d.age > 0.2 && dist < 86) {
              d.x += (dx / Math.max(1, dist)) * 340 * dt;
              d.y += (dy / Math.max(1, dist)) * 340 * dt;
            }
            if (d.age > 0.22 && dist < 24) {
              if (d.kind === 'gem') {
                gameAudio.playGem();
                const gemTxtColor =
                  d.gemValue >= 10
                    ? '#38bdf8'
                    : d.gemValue >= 5
                    ? '#fb7185'
                    : d.gemValue >= 2
                    ? '#c084fc'
                    : '#34d399';
                spawnParticles(d.x, d.y, gemTxtColor, 8, 110);
                spawnPopup(d.x, d.y - 6, `+${d.gemValue} Gems`, gemTxtColor, 0.85);
                onQuestEventRef.current?.('collect_gems', d.gemValue);
                onUpdateProfileRef.current((prev) => ({ ...prev, gems: prev.gems + d.gemValue }));
              } else if (d.itemId) {
                const pickedId = d.itemId;
                gameAudio.playPlace();
                onUpdateProfileRef.current((prev) => ({
                  ...prev,
                  inventory: {
                    ...prev.inventory,
                    [pickedId]: (prev.inventory[pickedId] || 0) + 1,
                  },
                }));
              }
              s.drops.splice(i, 1);
            }
          }

          // Shared multiplayer world drops proximity pickup
          if (Array.isArray(w.droppedItems) && w.droppedItems.length > 0 && onPickupWorldDropRef.current) {
            const nowEpochDrop = Date.now();
            for (const wd of w.droppedItems) {
              const lastAttempt = claimedDrops.get(wd.id) || 0;
              if (nowEpochDrop - lastAttempt < 1500) continue;
              const ownGraceOk =
                wd.droppedBy.toLowerCase() !== p.username.toLowerCase() ||
                nowEpochDrop - wd.droppedAt > 1200;
              if (!ownGraceOk) continue;
              const dist = Math.hypot(playerMidX - wd.x, playerMidY - wd.y);
              if (dist < 28) {
                claimedDrops.set(wd.id, nowEpochDrop);
                onPickupWorldDropRef.current(wd.id);
              }
            }
          }

          if (playerPosRef) {
            playerPosRef.current = { x: s.px, y: s.py, facing: s.facing };
          }

          // Update particles
          for (let i = 0; i < s.particles.length; i++) {
            const pt = s.particles[i];
            if (!pt.active) continue;
            pt.life += dt;
            if (pt.life >= pt.maxLife) {
              pt.active = false;
              continue;
            }
            pt.vy += 420 * dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
          }

          // Update floating text popups
          for (let i = 0; i < s.popups.length; i++) {
            const pop = s.popups[i];
            if (!pop.active) continue;
            pop.life += dt;
            if (pop.life >= pop.maxLife) {
              pop.active = false;
              continue;
            }
            pop.y += pop.vy * dt;
            pop.vy *= Math.pow(0.28, dt);
          }

          // Update ambient snow/particles
          for (let i = 0; i < s.flakes.length; i++) {
            const f = s.flakes[i];
            f.y += f.speed * dt;
            f.x += Math.sin(now * 0.001 + f.drift) * 18 * dt;
            if (f.y > viewH + 10) {
              f.y = -10;
              f.x = Math.random() * viewW;
            }
          }
          // Broadcast online presence smoothly (~45ms when moving/punching/switching world, ~1500ms idle)
          if (onPositionBroadcastRef.current) {
            const isPunching = s.punchTimer > 0;
            const moved =
              w.name !== lastSentWorld ||
              Math.abs(s.px - lastSentX) > 2 ||
              Math.abs(s.py - lastSentY) > 2 ||
              s.facing !== lastSentFacing ||
              isPunching !== lastSentPunch;
            const interval = moved ? 45 : 1500;
            if (now - lastPresenceSentAt >= interval) {
              lastPresenceSentAt = now;
              lastSentWorld = w.name;
              lastSentX = s.px;
              lastSentY = s.py;
              lastSentFacing = s.facing;
              lastSentPunch = isPunching;
              onPositionBroadcastRef.current(
                Math.round(s.px),
                Math.round(s.py),
                s.facing,
                isPunching,
              );
            }
          }
        }
      }

      // Camera follow + shake
      const targetCamX = Math.max(
        0,
        Math.min(w.width * TILE_SIZE - viewW, s.px + s.w / 2 - viewW / 2),
      );
      const targetCamY = Math.max(
        0,
        Math.min(w.height * TILE_SIZE - viewH, s.py + s.h / 2 - viewH / 2),
      );
      s.camX += (targetCamX - s.camX) * Math.min(1, dt * 10);
      s.camY += (targetCamY - s.camY) * Math.min(1, dt * 10);

      let shakeX = 0;
      let shakeY = 0;
      if (s.shakeTimer > 0) {
        s.shakeTimer = Math.max(0, s.shakeTimer - dt);
        shakeX = (Math.random() - 0.5) * 2 * s.shakeIntensity;
        shakeY = (Math.random() - 0.5) * 2 * s.shakeIntensity;
      }

      // ================= RENDER =================
      ctx.save();
      // Cached sky gradient per theme + height
      if (!cachedSkyGrad || cachedSkyTheme !== w.theme || cachedSkyHeight !== viewH) {
        const g = ctx.createLinearGradient(0, 0, 0, viewH);
        if (w.theme === 'winter') {
          g.addColorStop(0, '#0c162c');
          g.addColorStop(0.42, '#1d3763');
          g.addColorStop(0.78, '#3f689c');
          g.addColorStop(1, '#79a6d2');
        } else if (w.theme === 'cavern') {
          g.addColorStop(0, '#120d1d');
          g.addColorStop(0.48, '#241a38');
          g.addColorStop(0.85, '#3b2b52');
          g.addColorStop(1, '#533b66');
        } else if (w.theme === 'sky') {
          g.addColorStop(0, '#1d3f8f');
          g.addColorStop(0.45, '#3b82f6');
          g.addColorStop(0.8, '#7dd3fc');
          g.addColorStop(1, '#e0f2fe');
        } else {
          g.addColorStop(0, '#1e4ea8');
          g.addColorStop(0.45, '#38bdf8');
          g.addColorStop(0.82, '#93e1fc');
          g.addColorStop(1, '#e0f7ff');
        }
        cachedSkyGrad = g;
        cachedSkyTheme = w.theme;
        cachedSkyHeight = viewH;
      }
      ctx.fillStyle = cachedSkyGrad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Parallax celestial body, clouds/aurora & multi-ridge mountains
      const nowPerf = performance.now();
      if (w.theme === 'winter') {
        // Twinkling winter stars
        ctx.fillStyle = 'rgba(226, 240, 255, 0.72)';
        for (let i = 0; i < 28; i++) {
          const sx = ((i * 197 + 43) % Math.max(400, viewW)) - ((s.camX * 0.03) % 240);
          const sy = (i * 89 + 21) % Math.max(120, viewH * 0.42);
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(nowPerf * 0.0018 + i));
          ctx.globalAlpha = tw;
          ctx.fillRect(((sx % viewW) + viewW) % viewW, sy, i % 4 === 0 ? 2 : 1.5, i % 4 === 0 ? 2 : 1.5);
        }
        ctx.globalAlpha = 1;

        // Glowing arctic moon
        const moonX = viewW * 0.82 - s.camX * 0.02;
        const moonY = viewH * 0.17;
        const moonGlow = ctx.createRadialGradient(moonX, moonY, 10, moonX, moonY, 85);
        moonGlow.addColorStop(0, 'rgba(224, 242, 254, 0.38)');
        moonGlow.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = moonGlow;
        ctx.beginPath();
        ctx.arc(moonX, moonY, 85, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f0f9ff';
        ctx.beginPath();
        ctx.arc(moonX, moonY, 22, 0, Math.PI * 2);
        ctx.fill();

        // Subtle northern aurora dual ribbon
        ctx.save();
        const auroraGrad = ctx.createLinearGradient(0, viewH * 0.04, 0, viewH * 0.3);
        auroraGrad.addColorStop(0, 'rgba(52, 211, 153, 0)');
        auroraGrad.addColorStop(0.45, 'rgba(52, 211, 153, 0.14)');
        auroraGrad.addColorStop(0.7, 'rgba(56, 189, 248, 0.16)');
        auroraGrad.addColorStop(1, 'rgba(129, 140, 248, 0)');
        ctx.fillStyle = auroraGrad;
        ctx.beginPath();
        ctx.moveTo(0, viewH * 0.28);
        for (let ax = 0; ax <= viewW + 80; ax += 80) {
          const ay = viewH * 0.13 + Math.sin(ax * 0.008 + nowPerf * 0.0007) * 20;
          ctx.lineTo(ax, ay);
        }
        ctx.lineTo(viewW, viewH * 0.32);
        ctx.lineTo(0, viewH * 0.32);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (w.theme === 'sky' || w.theme === 'meadow') {
        const sunX = viewW * 0.78 - s.camX * 0.025;
        const sunY = viewH * 0.18;
        // Soft diagonal sunbeams
        ctx.save();
        ctx.fillStyle = 'rgba(254, 249, 195, 0.075)';
        for (let r = 0; r < 3; r++) {
          const rx = sunX - 40 - r * 140 + Math.sin(nowPerf * 0.0004 + r) * 18;
          ctx.beginPath();
          ctx.moveTo(rx, 0);
          ctx.lineTo(rx + 65, 0);
          ctx.lineTo(rx - 190, viewH);
          ctx.lineTo(rx - 280, viewH);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        const sunGlow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 130);
        sunGlow.addColorStop(0, 'rgba(254, 240, 138, 0.65)');
        sunGlow.addColorStop(0.4, 'rgba(253, 224, 71, 0.2)');
        sunGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = sunGlow;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(sunX, sunY, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sunX - 4, sunY - 4, 14, 0, Math.PI * 2);
        ctx.fill();

        // Soft layered pixel clouds with warm crown & underside shade
        for (let c = 0; c < 6; c++) {
          const span = viewW + 280;
          const cx = Math.round((((c * 260 + nowPerf * 0.008 - s.camX * 0.08) % span) + span) % span - 140);
          const cy = Math.round(viewH * (0.12 + (c % 3) * 0.08));
          ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
          ctx.fillRect(cx + 8, cy - 10, 56, 12);
          ctx.fillRect(cx + 18, cy - 16, 32, 8);
          ctx.fillRect(cx, cy, 80, 14);
          ctx.fillStyle = 'rgba(254, 252, 232, 0.5)';
          ctx.fillRect(cx + 18, cy - 16, 28, 3);
          ctx.fillStyle = 'rgba(186, 230, 253, 0.48)';
          ctx.fillRect(cx + 4, cy + 12, 72, 5);
        }
      } else if (w.theme === 'cavern') {
        // Distant glowing underground crystal spires
        for (let c = 0; c < 10; c++) {
          const cx = ((c * 190 - s.camX * 0.09) % (viewW + 180) + (viewW + 180)) % (viewW + 180) - 90;
          const spireH = 48 + (c % 3) * 20;
          ctx.fillStyle = c % 2 === 0 ? 'rgba(139, 92, 246, 0.2)' : 'rgba(56, 189, 248, 0.16)';
          ctx.beginPath();
          ctx.moveTo(cx, 0);
          ctx.lineTo(cx + 18, spireH);
          ctx.lineTo(cx + 36, 0);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = c % 2 === 0 ? 'rgba(216, 180, 254, 0.26)' : 'rgba(186, 230, 253, 0.22)';
          ctx.beginPath();
          ctx.moveTo(cx + 12, 0);
          ctx.lineTo(cx + 18, spireH * 0.85);
          ctx.lineTo(cx + 22, 0);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Far parallax mountain range + crisp rim highlight
      const farShift = (s.camX * 0.09) % 220;
      ctx.fillStyle =
        w.theme === 'winter'
          ? 'rgba(30, 48, 84, 0.68)'
          : w.theme === 'cavern'
          ? 'rgba(29, 20, 46, 0.7)'
          : 'rgba(30, 58, 108, 0.32)';
      ctx.beginPath();
      ctx.moveTo(0, viewH);
      for (let mx = -140; mx <= viewW + 220; mx += 110) {
        const pxX = mx - farShift;
        const peak = viewH * 0.44 + Math.sin((mx + s.camX * 0.09) * 0.009) * 48;
        ctx.lineTo(pxX, peak);
      }
      ctx.lineTo(viewW, viewH);
      ctx.closePath();
      ctx.fill();

      if (w.theme === 'winter') {
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.32)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let mx = -140; mx <= viewW + 220; mx += 110) {
          const pxX = mx - farShift;
          const peak = viewH * 0.44 + Math.sin((mx + s.camX * 0.09) * 0.009) * 48;
          if (mx === -140) ctx.moveTo(pxX, peak);
          else ctx.lineTo(pxX, peak);
        }
        ctx.stroke();
      }

      // Subtle atmospheric horizon haze separating mountain ranges
      const hazeGrad = ctx.createLinearGradient(0, viewH * 0.42, 0, viewH * 0.72);
      if (w.theme === 'winter') {
        hazeGrad.addColorStop(0, 'rgba(186, 230, 253, 0)');
        hazeGrad.addColorStop(1, 'rgba(186, 230, 253, 0.14)');
      } else if (w.theme === 'cavern') {
        hazeGrad.addColorStop(0, 'rgba(139, 92, 246, 0)');
        hazeGrad.addColorStop(1, 'rgba(139, 92, 246, 0.1)');
      } else {
        hazeGrad.addColorStop(0, 'rgba(224, 242, 254, 0)');
        hazeGrad.addColorStop(1, 'rgba(224, 242, 254, 0.22)');
      }
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(0, viewH * 0.42, viewW, viewH * 0.3);

      // Closer parallax ridge + pine silhouettes for winter & meadow
      const nearShift = (s.camX * 0.18) % 192;
      ctx.fillStyle =
        w.theme === 'winter'
          ? 'rgba(16, 28, 52, 0.78)'
          : w.theme === 'cavern'
          ? 'rgba(20, 14, 34, 0.82)'
          : 'rgba(15, 42, 68, 0.38)';
      ctx.beginPath();
      ctx.moveTo(0, viewH);
      for (let mx = -160; mx <= viewW + 240; mx += 96) {
        const pxX = mx - nearShift;
        const peak = viewH * 0.56 + Math.cos((mx + s.camX * 0.18) * 0.013) * 40;
        ctx.lineTo(pxX, peak);
      }
      ctx.lineTo(viewW, viewH);
      ctx.closePath();
      ctx.fill();

      if (w.theme === 'winter' || w.theme === 'meadow') {
        const isWin = w.theme === 'winter';
        for (let mx = -120; mx <= viewW + 200; mx += 84) {
          const pxX = Math.round(mx - ((s.camX * 0.22) % 168));
          const baseY = Math.round(viewH * 0.57 + Math.cos((mx + s.camX * 0.18) * 0.013) * 34);
          ctx.fillStyle = isWin ? 'rgba(12, 22, 42, 0.82)' : 'rgba(20, 62, 50, 0.42)';
          ctx.fillRect(pxX - 10, baseY - 10, 20, 14);
          ctx.fillRect(pxX - 7, baseY - 22, 14, 12);
          ctx.fillRect(pxX - 4, baseY - 32, 8, 10);
          ctx.fillStyle = isWin ? 'rgba(224, 242, 254, 0.32)' : 'rgba(134, 239, 172, 0.22)';
          ctx.fillRect(pxX - 4, baseY - 32, 6, 3);
          ctx.fillRect(pxX - 7, baseY - 22, 8, 2);
        }
      }

      // Ambient snowfall / sunlit pollen / cavern spores
      if (w.theme === 'winter' || w.theme === 'sky') {
        for (let i = 0; i < s.flakes.length; i++) {
          const f = s.flakes[i];
          const sz = Math.max(2, f.r * 1.75);
          ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 255, 255, 0.85)' : 'rgba(203, 228, 255, 0.52)';
          ctx.fillRect(Math.round(f.x), Math.round(f.y), sz, sz);
        }
      } else if (w.theme === 'meadow') {
        for (let i = 0; i < s.flakes.length; i += 2) {
          const f = s.flakes[i];
          const pulse = 0.25 + 0.35 * Math.abs(Math.sin(nowPerf * 0.002 + i));
          ctx.fillStyle = i % 4 === 0 ? `rgba(254, 249, 195, ${pulse})` : `rgba(255, 255, 255, ${pulse * 0.8})`;
          ctx.fillRect(Math.round(f.x), Math.round(f.y), 2.5, 2.5);
        }
      } else if (w.theme === 'cavern') {
        for (let i = 0; i < s.flakes.length; i += 2) {
          const f = s.flakes[i];
          const pulse = 0.3 + 0.3 * Math.abs(Math.sin(nowPerf * 0.0025 + i));
          ctx.fillStyle = i % 4 === 0 ? `rgba(192, 132, 252, ${pulse})` : `rgba(56, 189, 248, ${pulse * 0.9})`;
          ctx.fillRect(Math.round(f.x), Math.round(f.y), 2.5, 2.5);
        }
      }

      ctx.translate(-Math.round(s.camX + shakeX), -Math.round(s.camY + shakeY));

      const startCol = Math.max(0, Math.floor(s.camX / TILE_SIZE) - 1);
      const endCol = Math.min(w.width - 1, Math.ceil((s.camX + viewW) / TILE_SIZE) + 1);
      const startRow = Math.max(0, Math.floor(s.camY / TILE_SIZE) - 1);
      const endRow = Math.min(w.height - 1, Math.ceil((s.camY + viewH) / TILE_SIZE) + 1);

      ctx.imageSmoothingEnabled = false;

      // Draw textured background walls
      for (let ty = startRow; ty <= endRow; ty++) {
        for (let tx = startCol; tx <= endCol; tx++) {
          const bg = w.bgTiles[ty * w.width + tx];
          if (!bg || bg === 'none') continue;
          const x = tx * TILE_SIZE;
          const y = ty * TILE_SIZE;
          const bgCanvas = getBgTileCanvas(bg);
          ctx.drawImage(bgCanvas, x, y, TILE_SIZE, TILE_SIZE);
        }
      }

      // Subtle World Lock aura if claimed
      if (w.worldLockPos) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.03)';
        ctx.fillRect(0, 0, w.width * TILE_SIZE, w.height * TILE_SIZE);
      }

      // Contact ambient occlusion shadows beneath solid blocks & beside walls
      ctx.fillStyle = 'rgba(6, 10, 22, 0.24)';
      for (let ty = Math.max(1, startRow); ty <= endRow; ty++) {
        for (let tx = startCol; tx <= endCol; tx++) {
          const curTile = w.tiles[ty * w.width + tx];
          if (curTile && curTile !== 'air' && ITEMS[curTile]?.solid) continue;
          const tileAbove = w.tiles[(ty - 1) * w.width + tx];
          if (tileAbove && tileAbove !== 'air' && ITEMS[tileAbove]?.solid) {
            ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, 6);
          }
          if (tx > 0) {
            const tileLeft = w.tiles[ty * w.width + (tx - 1)];
            if (tileLeft && tileLeft !== 'air' && ITEMS[tileLeft]?.solid) {
              ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, 4, TILE_SIZE);
            }
          }
        }
      }

      // Draw foreground tiles with pixel-art sprite caching & lighting
      for (let ty = startRow; ty <= endRow; ty++) {
        for (let tx = startCol; tx <= endCol; tx++) {
          const tileId = w.tiles[ty * w.width + tx];
          if (!tileId || tileId === 'air') continue;
          const item = ITEMS[tileId];
          if (!item) continue;

          const x = tx * TILE_SIZE;
          const y = ty * TILE_SIZE;

          if (tileId === 'white_door') {
            // Outer stone door threshold & luminous swirling portal interior
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(x + 4, y + 1, TILE_SIZE - 8, TILE_SIZE - 1);
            const doorGlow = ctx.createLinearGradient(x, y + 4, x, y + TILE_SIZE);
            doorGlow.addColorStop(0, '#38bdf8');
            doorGlow.addColorStop(0.5, '#1d4ed8');
            doorGlow.addColorStop(1, '#0f172a');
            ctx.fillStyle = doorGlow;
            ctx.fillRect(x + 8, y + 5, TILE_SIZE - 16, TILE_SIZE - 7);
            const portalWave = Math.sin(nowPerf * 0.006) * 2;
            ctx.fillStyle = 'rgba(224, 242, 254, 0.52)';
            ctx.fillRect(x + 10, y + 7 + Math.max(0, portalWave), 4, TILE_SIZE - 14);
            ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
            ctx.fillRect(x + 16, y + 10 - portalWave * 0.6, 5, 5);
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 5.5, y + 2.5, TILE_SIZE - 11, TILE_SIZE - 3.5);
            ctx.fillStyle = '#facc15';
            ctx.fillRect(x + TILE_SIZE - 13, y + 17, 4, 4);
            continue;
          }

          if (tileId === 'lava_block') {
            const pulse = Math.sin(nowPerf * 0.006 + tx * 0.8) * 2.5;
            const lavaGrad = ctx.createLinearGradient(x, y + 4, x, y + TILE_SIZE);
            lavaGrad.addColorStop(0, '#f97316');
            lavaGrad.addColorStop(0.45, '#dc2626');
            lavaGrad.addColorStop(1, '#7f1d1d');
            ctx.fillStyle = lavaGrad;
            ctx.fillRect(x, y + 4, TILE_SIZE, TILE_SIZE - 4);
            ctx.fillStyle = '#fb923c';
            ctx.fillRect(x, y + 4 + pulse * 0.35, TILE_SIZE, 6);
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(x + 6 + Math.sin(nowPerf * 0.004 + tx) * 4, y + 7, 8, 3);
            ctx.fillRect(x + 22, y + 18, 6, 3);
            ctx.fillStyle = 'rgba(251, 146, 60, 0.16)';
            ctx.fillRect(x, y - 6, TILE_SIZE, 10);
            continue;
          }

          if (tileId === 'water_block') {
            const wave = Math.sin(nowPerf * 0.0045 + tx * 0.9) * 2;
            const airAbove = ty > 0 && w.tiles[(ty - 1) * w.width + tx] === 'air';
            const topY = airAbove ? y + 3 + wave * 0.45 : y;
            const wGrad = ctx.createLinearGradient(x, topY, x, y + TILE_SIZE);
            wGrad.addColorStop(0, airAbove ? 'rgba(56, 189, 248, 0.62)' : 'rgba(14, 165, 233, 0.56)');
            wGrad.addColorStop(1, 'rgba(3, 105, 161, 0.68)');
            ctx.fillStyle = wGrad;
            ctx.fillRect(x, topY, TILE_SIZE, TILE_SIZE - (topY - y));
            if (airAbove) {
              ctx.fillStyle = 'rgba(224, 242, 254, 0.82)';
              ctx.fillRect(x, topY, TILE_SIZE, 3);
              ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
              ctx.fillRect(x + 4 + wave * 1.4, topY + 4, 14, 2);
            }
            const causticShift = Math.sin(nowPerf * 0.003 + tx + ty) * 3;
            ctx.fillStyle = 'rgba(186, 230, 253, 0.24)';
            ctx.fillRect(x + 6 + causticShift, y + 14, 11, 2);
            ctx.fillRect(x + 16 - causticShift, y + 25, 11, 2);
            continue;
          }

          if (tileId === 'torch_block') {
            const flicker = Math.sin(nowPerf * 0.016 + tx * 1.7) * 2;
            const glowR = 36 + flicker * 2;
            const tGlow = ctx.createRadialGradient(x + 18, y + 11, 3, x + 18, y + 11, glowR);
            tGlow.addColorStop(0, 'rgba(251, 191, 36, 0.36)');
            tGlow.addColorStop(0.5, 'rgba(249, 115, 22, 0.14)');
            tGlow.addColorStop(1, 'rgba(249, 115, 22, 0)');
            ctx.fillStyle = tGlow;
            ctx.beginPath();
            ctx.arc(x + 18, y + 11, glowR, 0, Math.PI * 2);
            ctx.fill();

            // Wooden bracket & shaft
            ctx.fillStyle = '#5c3416';
            ctx.fillRect(x + 15, y + 14, 6, 20);
            ctx.fillStyle = '#92400e';
            ctx.fillRect(x + 16, y + 15, 2, 18);
            ctx.fillStyle = '#475569';
            ctx.fillRect(x + 14, y + 13, 8, 3);
            // Multi-layer pixel flame
            ctx.fillStyle = '#ea580c';
            ctx.fillRect(x + 13, y + 6 + flicker * 0.25, 10, 8);
            ctx.fillStyle = '#facc15';
            ctx.fillRect(x + 15, y + 4 + flicker * 0.35, 6, 8);
            ctx.fillStyle = '#fefce8';
            ctx.fillRect(x + 16.5, y + 7 + flicker * 0.2, 3, 4);
            continue;
          }

          if (tileId === 'neon_block') {
            const pulse = 0.72 + Math.sin(nowPerf * 0.005 + tx + ty) * 0.28;
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = `rgba(6, 182, 212, ${0.22 * pulse})`;
            ctx.fillRect(x - 3, y - 3, TILE_SIZE + 6, TILE_SIZE + 6);
            ctx.strokeStyle = '#22d3ee';
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 3.5, y + 3.5, TILE_SIZE - 7, TILE_SIZE - 7);
            ctx.fillStyle = '#f472b6';
            ctx.fillRect(x + 11, y + 11, TILE_SIZE - 22, TILE_SIZE - 22);
            ctx.fillStyle = '#fdf2f8';
            ctx.fillRect(x + 14, y + 14, 4, 4);
            continue;
          }

          if (tileId === 'vending_machine') {
            const vend = w.vendingMachines?.[`${tx},${ty}`];
            ctx.fillStyle = '#1e3a8a';
            ctx.fillRect(x + 2, y + 1, TILE_SIZE - 4, TILE_SIZE - 1);
            ctx.fillStyle = '#2563eb';
            ctx.fillRect(x + 4, y + 3, TILE_SIZE - 10, TILE_SIZE - 5);
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 2, y + 1, TILE_SIZE - 4, TILE_SIZE - 1);
            ctx.fillStyle = '#0ea5e9';
            ctx.fillRect(x + 6, y + 5, TILE_SIZE - 12, 16);
            ctx.fillStyle = '#bae6fd';
            ctx.fillRect(x + 7, y + 6, 3, 12);
            if (vend?.itemId && ITEMS[vend.itemId] && vend.stock > 0) {
              ctx.save();
              ctx.translate(x + 11, y + 6);
              drawPixelItemIcon(ctx, vend.itemId, 14);
              ctx.restore();
            }
            ctx.fillStyle = '#facc15';
            ctx.fillRect(x + 7, y + 25, 10, 4);
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(x + 20, y + 24, 8, 7);
            continue;
          }

          if (
            tileId === 'small_lock' ||
            tileId === 'medium_lock' ||
            tileId === 'huge_lock' ||
            tileId === 'vending_lock'
          ) {
            const lockEntry = w.smallLocks.find((l) => l.x === tx && l.y === ty);
            const r = lockEntry?.radius ?? item.lockRadius ?? 4;
            const span = r * 2 + 1;
            ctx.strokeStyle =
              tileId === 'huge_lock'
                ? 'rgba(168, 85, 247, 0.35)'
                : tileId === 'medium_lock'
                ? 'rgba(52, 211, 153, 0.35)'
                : tileId === 'vending_lock'
                ? 'rgba(251, 191, 36, 0.45)'
                : 'rgba(148, 163, 184, 0.35)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect((tx - r) * TILE_SIZE, (ty - r) * TILE_SIZE, span * TILE_SIZE, span * TILE_SIZE);
          }

          if (tileId === 'world_lock' || tileId === 'titanium_lock') {
            const pulse = 0.3 + 0.18 * Math.sin(nowPerf * 0.004);
            const aura = ctx.createRadialGradient(x + 18, y + 18, 6, x + 18, y + 18, 34);
            aura.addColorStop(
              0,
              tileId === 'titanium_lock'
                ? `rgba(34, 211, 238, ${pulse})`
                : `rgba(250, 204, 21, ${pulse})`,
            );
            aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = aura;
            ctx.beginPath();
            ctx.arc(x + 18, y + 18, 34, 0, Math.PI * 2);
            ctx.fill();
          }

          if (tileId === 'rainbow_block') {
            const hue = Math.floor((nowPerf * 0.08 + tx * 18 + ty * 12) % 360);
            ctx.fillStyle = `hsl(${hue}, 84%, 56%)`;
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = `hsla(${(hue + 24) % 360}, 92%, 78%, 0.7)`;
            ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, 4);
            ctx.fillRect(x + 2, y + 2, 4, TILE_SIZE - 4);
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x + 0.75, y + 0.75, TILE_SIZE - 1.5, TILE_SIZE - 1.5);
          } else {
            const airAbove = ty > 0 && w.tiles[(ty - 1) * w.width + tx] === 'air';
            const sprite = getTileCanvas(tileId, item, airAbove);
            ctx.drawImage(sprite, x, y, TILE_SIZE, TILE_SIZE);
            if (
              (tileId === 'diamond_block' || tileId === 'gold_block' || tileId === 'emerald_block') &&
              Math.floor(nowPerf / 520 + tx * 3 + ty * 7) % 5 === 0
            ) {
              ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
              const gx = x + 10 + ((tx * 7 + ty * 3) % 14);
              const gy = y + 8 + ((tx * 5 + ty * 11) % 14);
              ctx.fillRect(gx - 1, gy - 4, 2, 8);
              ctx.fillRect(gx - 4, gy - 1, 8, 2);
            }
          }

          // Hit flash & progressive damage cracks
          const dmg = s.damageMap.get(`${tx},${ty}`);
          if (dmg) {
            if (dmg.flashUntil > nowPerf) {
              ctx.fillStyle = 'rgba(255,255,255,0.48)';
              ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            }
            const pct = dmg.hits / Math.max(1, item.hardness);
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.88)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + 7, y + 7);
            ctx.lineTo(x + 18, y + 16);
            if (pct > 0.35) {
              ctx.lineTo(x + 28, y + 10);
              ctx.moveTo(x + 18, y + 16);
              ctx.lineTo(x + 13, y + 29);
            }
            if (pct > 0.65) {
              ctx.moveTo(x + 18, y + 16);
              ctx.lineTo(x + 29, y + 27);
            }
            ctx.stroke();
          }
        }
      }

      // Draw planted Trees with layered pixel canopy & bark shading
      const nowEpoch = Date.now();
      for (const tree of w.trees) {
        if (tree.x < startCol - 1 || tree.x > endCol + 1) continue;
        const seedItem = ITEMS[tree.seedId];
        if (!seedItem) continue;
        const progress = Math.min(1, Math.max(0, (nowEpoch - tree.plantedAt) / Math.max(1, tree.growDurationMs)));
        const tx = tree.x * TILE_SIZE;
        const ty = tree.y * TILE_SIZE;
        const sway = Math.sin(nowPerf * 0.003 + tree.x) * (progress * 2);

        if (progress < 0.35) {
          ctx.fillStyle = '#5c3416';
          ctx.fillRect(tx + 16, ty + 24, 4, 12);
          ctx.fillStyle = seedItem.color;
          ctx.beginPath();
          ctx.arc(tx + 18 + sway, ty + 22, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = seedItem.accentColor;
          ctx.fillRect(tx + 15 + sway, ty + 18, 4, 4);
        } else {
          const trunkH = 14 + progress * 14;
          const trunkTop = ty + TILE_SIZE - trunkH;
          // Ground root shadow
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(tx + 11, ty + TILE_SIZE - 3, 14, 3);
          // Shaded trunk
          ctx.fillStyle = '#6b3e1f';
          ctx.fillRect(tx + 14, trunkTop, 8, trunkH);
          ctx.fillStyle = '#8b532b';
          ctx.fillRect(tx + 15, trunkTop, 3, trunkH);

          const radius = 10 + progress * 7;
          const cx = tx + 18 + sway;
          const cy = trunkTop;

          // Multi-lobed pixel canopy shadow silhouette + outline
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(cx, cy, radius + 1.5, 0, Math.PI * 2);
          ctx.moveTo(cx - radius * 0.55 + radius * 0.62 + 1.2, cy + radius * 0.15);
          ctx.arc(cx - radius * 0.55, cy + radius * 0.15, radius * 0.62 + 1.2, 0, Math.PI * 2);
          ctx.moveTo(cx + radius * 0.55 + radius * 0.62 + 1.2, cy + radius * 0.15);
          ctx.arc(cx + radius * 0.55, cy + radius * 0.15, radius * 0.62 + 1.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = seedItem.color;
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.moveTo(cx - radius * 0.55 + radius * 0.62, cy + radius * 0.15);
          ctx.arc(cx - radius * 0.55, cy + radius * 0.15, radius * 0.62, 0, Math.PI * 2);
          ctx.moveTo(cx + radius * 0.55 + radius * 0.62, cy + radius * 0.15);
          ctx.arc(cx + radius * 0.55, cy + radius * 0.15, radius * 0.62, 0, Math.PI * 2);
          ctx.fill();

          // Soft underside shade
          ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
          ctx.beginPath();
          ctx.arc(cx, cy + radius * 0.35, radius * 0.72, 0, Math.PI);
          ctx.fill();

          // Upper highlight foliage crown
          ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
          ctx.beginPath();
          ctx.arc(cx - radius * 0.24, cy - radius * 0.3, radius * 0.52, 0, Math.PI * 2);
          ctx.fill();

          if (progress >= 1) {
            ctx.fillStyle = seedItem.accentColor;
            ctx.fillRect(cx - 7, cy - 6, 6, 6);
            ctx.fillRect(cx + 2, cy + 1, 6, 6);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(cx - 6, cy - 5, 2, 2);
            ctx.fillRect(cx + 3, cy + 2, 2, 2);

            if (Math.floor(nowPerf / 320 + tree.x) % 2 === 0) {
              ctx.fillStyle = '#fef08a';
              ctx.fillRect(cx - 1, cy - radius - 6, 3, 7);
              ctx.fillRect(cx - 3, cy - radius - 4, 7, 3);
            }
          }
        }
      }

      // Draw dropped Gems & Items with crisp facets and textures
      for (const d of s.drops) {
        const bob = Math.sin(nowPerf * 0.008 + d.id) * 2.5;
        if (d.kind === 'gem') {
          const gemColor =
            d.gemValue >= 10
              ? '#38bdf8'
              : d.gemValue >= 5
              ? '#f43f5e'
              : d.gemValue >= 2
              ? '#a855f7'
              : '#10b981';
          const glintColor =
            d.gemValue >= 10
              ? '#e0f2fe'
              : d.gemValue >= 5
              ? '#ffe4e6'
              : d.gemValue >= 2
              ? '#f3e8ff'
              : '#d1fae5';

          ctx.fillStyle = gemColor;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y - 8 + bob);
          ctx.lineTo(d.x + 7, d.y + bob);
          ctx.lineTo(d.x, d.y + 8 + bob);
          ctx.lineTo(d.x - 7, d.y + bob);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = glintColor;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y - 6 + bob);
          ctx.lineTo(d.x - 4, d.y + bob);
          ctx.lineTo(d.x, d.y - 1 + bob);
          ctx.closePath();
          ctx.fill();
        } else if (d.itemId && ITEMS[d.itemId]) {
          ctx.save();
          ctx.translate(Math.round(d.x - 9), Math.round(d.y - 9 + bob));
          drawPixelItemIcon(ctx, d.itemId, 18);
          ctx.restore();
        }
      }

      // Draw Shared Multiplayer Dropped Items
      if (Array.isArray(w.droppedItems)) {
        for (let idx = 0; idx < w.droppedItems.length; idx++) {
          const wd = w.droppedItems[idx];
          if (!ITEMS[wd.itemId]) continue;
          const bob = Math.sin(nowPerf * 0.007 + idx) * 2.5;
          ctx.save();
          ctx.translate(Math.round(wd.x - 10), Math.round(wd.y - 10 + bob));
          drawPixelItemIcon(ctx, wd.itemId, 20);
          ctx.restore();
          if (wd.count > 1) {
            ctx.font = '700 10px JetBrains Mono, monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#0f172a';
            ctx.fillText(`${wd.count}`, wd.x + 1, wd.y - 12 + bob);
            ctx.fillStyle = '#fef08a';
            ctx.fillText(`${wd.count}`, wd.x, wd.y - 13 + bob);
          }
        }
      }

      // Helper for rendering overhead speech & emote bubbles
      const drawBubble = (cx: number, topY: number, bubble: OverheadBubble) => {
        ctx.save();
        ctx.font = '600 11px Inter, sans-serif';
        const padX = 8;
        const text = bubble.text.slice(0, 64);
        const tw = ctx.measureText(text).width;
        const bw = Math.min(220, tw + padX * 2);
        const bh = 22;
        const bx = cx - bw / 2;
        const by = topY - bh - 4;

        ctx.fillStyle = bubble.kind === 'emote' ? 'rgba(14, 116, 144, 0.92)' : 'rgba(20, 23, 32, 0.92)';
        ctx.strokeStyle = bubble.kind === 'emote' ? '#67e8f9' : '#f3e6b3';
        ctx.lineWidth = 1.25;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(text, cx, by + 15, bw - 8);
        ctx.restore();
      };

      // Hover hint when pointing directly at another player
      const worldMouseX = s.mouseX + s.camX;
      const worldMouseY = s.mouseY + s.camY;
      const hoveredRemote = remotePlayersRef.current.find(
        (rp) => Math.hypot(worldMouseX - (rp.x + s.w / 2), worldMouseY - (rp.y + s.h / 2)) <= 28,
      );
      if (hoveredRemote) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.strokeRect(hoveredRemote.x - 4, hoveredRemote.y - 4, s.w + 8, s.h + 8);
        const label = `Click · ${hoveredRemote.username}`;
        ctx.font = '600 11px Inter, sans-serif';
        const tw = ctx.measureText(label).width;
        const bw = tw + 14;
        const bx = Math.max(s.camX + 4, Math.min(s.camX + viewW - bw - 4, hoveredRemote.x + s.w / 2 - bw / 2));
        const by = Math.max(s.camY + 4, hoveredRemote.y - 36);
        ctx.fillStyle = 'rgba(15, 18, 28, 0.94)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.25;
        ctx.fillRect(bx, by, bw, 20);
        ctx.strokeRect(bx, by, bw, 20);
        ctx.fillStyle = '#e0f2fe';
        ctx.textAlign = 'center';
        ctx.fillText(label, bx + bw / 2, by + 14);
        ctx.restore();
      }

      // Draw Target Cursor Highlight, Ghost Placement Preview & Smart Hover Tooltip
      const hoverTx = Math.floor(worldMouseX / TILE_SIZE);
      const hoverTy = Math.floor(worldMouseY / TILE_SIZE);
      const playerCenterX = (s.px + s.w / 2) / TILE_SIZE;
      const playerCenterY = (s.py + s.h / 2) / TILE_SIZE;
      const isWrenchSelected = selectedItemRef.current === 'wrench';
      const inReach =
        hoverTx >= 0 &&
        hoverTy >= 0 &&
        hoverTx < w.width &&
        hoverTy < w.height &&
        Math.hypot(hoverTx + 0.5 - playerCenterX, hoverTy + 0.5 - playerCenterY) <= REACH_TILES;
      if (
        !hoveredRemote &&
        hoverTx >= 0 &&
        hoverTy >= 0 &&
        hoverTx < w.width &&
        hoverTy < w.height &&
        (isWrenchSelected || inReach)
      ) {
        const hoverTileId = w.tiles[hoverTy * w.width + hoverTx];
        const treeAtHover = w.trees.find((t) => t.x === hoverTx && t.y === hoverTy);
        const sel = ITEMS[selectedItemRef.current];
        const spliceRecipe =
          sel?.category === 'seed' && treeAtHover ? findSpliceRecipe(treeAtHover.seedId, sel.id) : null;
        const canSpliceHere = Boolean(spliceRecipe);
        const canEditHover = canEditTile(w, hoverTx, hoverTy, p.username, p.clanId);

        // Ghost preview for placeable blocks / locks / vending / seeds on empty buildable air
        if (
          sel &&
          canEditHover &&
          inReach &&
          hoverTileId === 'air' &&
          !treeAtHover &&
          (p.inventory[sel.id] || 0) > 0 &&
          (sel.category === 'block' || sel.category === 'lock' || sel.category === 'vending' || sel.category === 'seed')
        ) {
          const canPlaceSeed =
            sel.category !== 'seed' || (hoverTy + 1 < w.height && isSolidAt(w, hoverTx, hoverTy + 1));
          if (canPlaceSeed) {
            ctx.save();
            ctx.globalAlpha = 0.42;
            ctx.translate(hoverTx * TILE_SIZE + 4, hoverTy * TILE_SIZE + 4);
            drawPixelItemIcon(ctx, sel.id, TILE_SIZE - 8);
            ctx.restore();
          }
        }

        ctx.strokeStyle = !canEditHover && !isWrenchSelected
          ? 'rgba(244, 63, 94, 0.72)'
          : isWrenchSelected
          ? '#38bdf8'
          : canSpliceHere
          ? '#facc15'
          : 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = canSpliceHere ? 3 : 2;
        ctx.strokeRect(hoverTx * TILE_SIZE + 1, hoverTy * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);

        // Crisp smart canvas tooltip for Splices, Growing Trees, Vending Machines & Signs
        let hoverLabel = '';
        let hoverAccent = '#f3e6b3';
        if (canSpliceHere && spliceRecipe) {
          hoverLabel = `SPLICE -> ${ITEMS[spliceRecipe.resultSeed]?.name || 'Mystery'}`;
          hoverAccent = '#fde047';
        } else if (treeAtHover) {
          const seedMeta = ITEMS[treeAtHover.seedId];
          const remainMs = Math.max(0, treeAtHover.plantedAt + treeAtHover.growDurationMs - Date.now());
          hoverLabel =
            remainMs <= 0
              ? `${seedMeta?.name || 'Tree'} · READY!`
              : `${seedMeta?.name || 'Tree'} · ${Math.ceil(remainMs / 1000)}s`;
          hoverAccent = remainMs <= 0 ? '#4ade80' : '#bae6fd';
        } else if (hoverTileId === 'vending_machine' || hoverTileId === 'vending_lock') {
          const vend = w.vendingMachines?.[`${hoverTx},${hoverTy}`];
          if (vend?.itemId && ITEMS[vend.itemId] && vend.stock > 0) {
            const curLabel = vend.currency === 'titanium_lock' ? 'TL' : 'WL';
            hoverLabel = `${ITEMS[vend.itemId].name} (${vend.stock}) · ${vend.priceLocks} ${curLabel}`;
            hoverAccent = '#67e8f9';
          } else {
            hoverLabel = 'Empty Vending · Wrench to stock';
            hoverAccent = '#cbd5e1';
          }
        } else if (hoverTileId === 'sign_block') {
          const msg = w.signs?.[`${hoverTx},${hoverTy}`];
          hoverLabel = msg ? `"${msg.slice(0, 34)}${msg.length > 34 ? '…' : ''}"` : 'Sign · Wrench to edit';
          hoverAccent = '#fde68a';
        }

        if (hoverLabel) {
          ctx.save();
          ctx.font = '600 11px Inter, sans-serif';
          const tw = ctx.measureText(hoverLabel).width;
          const bw = Math.min(240, tw + 16);
          const bh = 22;
          const bx = Math.max(s.camX + 4, Math.min(s.camX + viewW - bw - 4, (hoverTx + 0.5) * TILE_SIZE - bw / 2));
          const by = Math.max(s.camY + 4, hoverTy * TILE_SIZE - bh - 6);
          ctx.fillStyle = 'rgba(15, 18, 28, 0.94)';
          ctx.strokeStyle = hoverAccent;
          ctx.lineWidth = 1.25;
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeRect(bx, by, bw, bh);
          ctx.fillStyle = hoverAccent;
          ctx.textAlign = 'center';
          ctx.fillText(hoverLabel, bx + bw / 2, by + 15, bw - 10);
          ctx.restore();
        }
      }

      // Helper for rendering all Wings, Jetpacks, Hats, and Tools cleanly via shared pixel renderer
      const drawBackGear = (
        wearables: { hat: string | null; wings: string | null; tool: string | null },
        facing: 1 | -1,
      ) => {
        drawBackWearable(ctx, wearables.wings, facing, nowPerf);
      };

      const drawHeadAndTool = (
        wearables: { hat: string | null; wings: string | null; tool: string | null },
        facing: 1 | -1,
        punchExtend: number,
      ) => {
        drawHeadAndToolWearables(ctx, wearables, facing, punchExtend);
      };

      const drawPlayerTag = (
        cx: number,
        topY: number,
        username: string,
        fallbackColor: string,
        clanTag?: string | null,
      ) => {
        const mod = isCreatorMod(username);
        const label = clanTag ? `[${clanTag}] ${username}` : username;
        ctx.font = '600 12px Fredoka, Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
        ctx.fillText(label, cx + 1, topY + 1);
        if (mod) {
          const tw = Math.max(40, ctx.measureText(label).width);
          const phase = (nowPerf * 0.14) % 360;
          const grad = ctx.createLinearGradient(cx - tw / 2, 0, cx + tw / 2, 0);
          grad.addColorStop(0, `hsl(${phase % 360}, 95%, 68%)`);
          grad.addColorStop(0.25, `hsl(${(phase + 90) % 360}, 95%, 68%)`);
          grad.addColorStop(0.5, `hsl(${(phase + 180) % 360}, 95%, 68%)`);
          grad.addColorStop(0.75, `hsl(${(phase + 270) % 360}, 95%, 68%)`);
          grad.addColorStop(1, `hsl(${(phase + 360) % 360}, 95%, 68%)`);
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = !w.invisibleLock && w.owner?.toLowerCase() === username.toLowerCase() ? '#fde047' : fallbackColor;
        }
        ctx.fillText(label, cx, topY);
      };

      // Draw Remote Online Players with smooth interpolation
      const activeRemoteIds = new Set<string>();
      for (const rp of remotePlayersRef.current) {
        activeRemoteIds.add(rp.id);
        const cur = remoteLerp.get(rp.id) || { x: rp.x, y: rp.y };
        cur.x += (rp.x - cur.x) * Math.min(1, dt * 24);
        cur.y += (rp.y - cur.y) * Math.min(1, dt * 24);
        remoteLerp.set(rp.id, cur);

        ctx.save();
        ctx.translate(Math.round(cur.x + s.w / 2), Math.round(cur.y + s.h));
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        drawBackGear(rp.wearables, rp.facing);

        const remotePunchExtend = rp.punching ? rp.facing * 8 : 0;
        drawPixelCharacter(ctx, {
          skinColor: rp.skinColor,
          facing: rp.facing,
          scale: 1.125,
          punchExtend: remotePunchExtend,
        });

        drawHeadAndTool(rp.wearables, rp.facing, remotePunchExtend);
        ctx.restore();

        drawPlayerTag(cur.x + s.w / 2, cur.y - 13, rp.username, '#a7f3d0', rp.clanTag);

        const rBubble = chatBubblesRef.current[rp.username.toLowerCase()];
        if (rBubble && Date.now() < rBubble.until) {
          drawBubble(cur.x + s.w / 2, cur.y - 24, rBubble);
        }
      }
      for (const id of remoteLerp.keys()) {
        if (!activeRemoteIds.has(id)) remoteLerp.delete(id);
      }

      // Draw Player Character
      const blinkHide = s.invulnTimer > 0 && Math.floor(nowPerf / 70) % 2 === 0;
      if (!blinkHide) {
        ctx.save();
        const footX = Math.round(s.px + s.w / 2);
        const footY = Math.round(s.py + s.h);
        ctx.translate(footX, footY);
        if (s.onGround) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.beginPath();
          ctx.ellipse(0, 0, 13, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.scale(s.squashX, s.squashY);

        drawBackGear(p.wearables, s.facing);

        const stride = s.vx !== 0 && s.onGround ? Math.sin(s.walkPhase) * 3.5 : 0;
        const punchExtend = s.punchTimer > 0 ? s.facing * 8 : 0;

        drawPixelCharacter(ctx, {
          skinColor: p.skinColor,
          facing: s.facing,
          scale: 1.125,
          walkStride: stride,
          punchExtend,
        });

        drawHeadAndTool(p.wearables, s.facing, punchExtend);

        ctx.restore();

        // Player Name Tag
        drawPlayerTag(s.px + s.w / 2, s.py - 13, p.username, '#ffffff', p.clanTag);

        const myBubble = chatBubblesRef.current[p.username.toLowerCase()];
        if (myBubble && Date.now() < myBubble.until) {
          drawBubble(s.px + s.w / 2, s.py - 24, myBubble);
        }
      }

      // Draw Punch Crescent Swing Arc
      if (s.punchTimer > 0 && !blinkHide) {
        const punchPct = 1 - s.punchTimer / 0.16;
        const arcCx = s.px + s.w / 2 + s.facing * (12 + punchPct * 8);
        const arcCy = s.py + s.h * 0.45;
        ctx.save();
        ctx.globalAlpha = Math.max(0.15, 1 - punchPct);
        ctx.strokeStyle = p.wearables.tool === 'laser_drill' ? '#22d3ee' : p.wearables.tool ? '#fde047' : '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (s.facing === 1) {
          ctx.arc(arcCx, arcCy, 14, -Math.PI * 0.42, Math.PI * 0.42);
        } else {
          ctx.arc(arcCx, arcCy, 14, Math.PI * 0.58, Math.PI * 1.42);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Draw Pooled Particles
      for (let i = 0; i < s.particles.length; i++) {
        const pt = s.particles[i];
        if (!pt.active) continue;
        const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // Draw Floating World Popups (+Gems, SPLICED!, HARVESTED!, TREASURE!, BOING!)
      for (let i = 0; i < s.popups.length; i++) {
        const pop = s.popups[i];
        if (!pop.active) continue;
        const alpha = Math.max(0, 1 - Math.pow(pop.life / pop.maxLife, 1.6));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '700 12px Fredoka, Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
        ctx.fillText(pop.text, Math.round(pop.x) + 1, Math.round(pop.y) + 1);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, Math.round(pop.x), Math.round(pop.y));
        ctx.restore();
      }

      ctx.restore();

      // Subtle atmospheric edge vignette so world center pops cleanly
      const vigR = Math.max(viewW, viewH) * 0.72;
      const vig = ctx.createRadialGradient(
        viewW * 0.5,
        viewH * 0.5,
        vigR * 0.48,
        viewW * 0.5,
        viewH * 0.5,
        vigR,
      );
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(6, 10, 20, 0.22)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewW, viewH);

      // Screen-Space Toggleable World Radar Minimap
      if (showRadarRef.current && viewW >= 540) {
        const cellW = 2.5;
        const cellH = 2.5;
        const mapW = Math.round(w.width * cellW);
        const mapH = Math.round(w.height * cellH);
        const rx = viewW - mapW - 14;
        const ry = viewH - mapH - 72;

        ctx.save();
        ctx.fillStyle = 'rgba(15, 18, 28, 0.86)';
        ctx.strokeStyle = '#485468';
        ctx.lineWidth = 2;
        ctx.fillRect(rx - 4, ry - 18, mapW + 8, mapH + 22);
        ctx.strokeRect(rx - 4, ry - 18, mapW + 8, mapH + 22);

        ctx.font = '700 10px Inter, sans-serif';
        ctx.fillStyle = '#f3e6b3';
        ctx.textAlign = 'left';
        ctx.fillText(`${w.name} Radar [M]`, rx, ry - 5);

        for (let ty = 0; ty < w.height; ty++) {
          for (let tx = 0; tx < w.width; tx++) {
            const tid = w.tiles[ty * w.width + tx];
            if (!tid || tid === 'air') continue;
            if (tid === 'white_door') ctx.fillStyle = '#f8fafc';
            else if (tid === 'world_lock' || tid === 'titanium_lock') ctx.fillStyle = '#facc15';
            else if (tid === 'vending_machine' || tid === 'vending_lock') ctx.fillStyle = '#38bdf8';
            else if (tid === 'lava_block') ctx.fillStyle = '#ef4444';
            else if (tid === 'water_block') ctx.fillStyle = '#0ea5e9';
            else if (tid === 'bedrock') ctx.fillStyle = '#334155';
            else ctx.fillStyle = ITEMS[tid]?.color || '#64748b';
            ctx.fillRect(rx + tx * cellW, ry + ty * cellH, cellW, cellH);
          }
        }

        // Camera viewport box
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(
          rx + (s.camX / TILE_SIZE) * cellW,
          ry + (s.camY / TILE_SIZE) * cellH,
          (viewW / TILE_SIZE) * cellW,
          (viewH / TILE_SIZE) * cellH,
        );

        // Remote players
        ctx.fillStyle = '#34d399';
        for (const rp of remotePlayersRef.current) {
          ctx.fillRect(rx + (rp.x / TILE_SIZE) * cellW - 1, ry + (rp.y / TILE_SIZE) * cellH - 1, 3.5, 3.5);
        }

        // Local player
        ctx.fillStyle = '#fde047';
        ctx.fillRect(rx + (s.px / TILE_SIZE) * cellW - 1.5, ry + (s.py / TILE_SIZE) * cellH - 1.5, 4, 4);
        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('mousemove', updateMousePos);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  const setTouchKey = (key: 'left' | 'right' | 'jump' | 'punch', down: boolean) => {
    touchControlsRef.current[key] = down;
    if (key === 'jump' && down) {
      simRef.current.jumpBuffer = 0.12;
    }
    if (key === 'punch' && down) {
      simRef.current.punchQueued = true;
    }
  };

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden select-none touch-none">
      <canvas ref={canvasRef} className="block w-full h-full cursor-crosshair touch-none" />
      {showTouchControls && !paused && (
        <>
          <div className="fixed bottom-3 left-3 z-30 flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              aria-label="Move Left"
              onPointerDown={(e) => {
                e.preventDefault();
                setTouchKey('left', true);
              }}
              onPointerUp={() => setTouchKey('left', false)}
              onPointerCancel={() => setTouchKey('left', false)}
              onPointerLeave={() => setTouchKey('left', false)}
              className="w-13 h-13 rounded-[4px] bg-[#18181d]/80 active:bg-[#2d3e52] border-2 border-[#485468] text-white text-xl font-bold shadow-lg touch-none flex items-center justify-center"
            >
              ◀
            </button>
            <button
              type="button"
              aria-label="Move Right"
              onPointerDown={(e) => {
                e.preventDefault();
                setTouchKey('right', true);
              }}
              onPointerUp={() => setTouchKey('right', false)}
              onPointerCancel={() => setTouchKey('right', false)}
              onPointerLeave={() => setTouchKey('right', false)}
              className="w-13 h-13 rounded-[4px] bg-[#18181d]/80 active:bg-[#2d3e52] border-2 border-[#485468] text-white text-xl font-bold shadow-lg touch-none flex items-center justify-center"
            >
              ▶
            </button>
          </div>
          <div className="fixed bottom-3 right-3 z-30 flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              aria-label="Punch"
              onPointerDown={(e) => {
                e.preventDefault();
                setTouchKey('punch', true);
              }}
              onPointerUp={() => setTouchKey('punch', false)}
              onPointerCancel={() => setTouchKey('punch', false)}
              onPointerLeave={() => setTouchKey('punch', false)}
              className="w-13 h-13 rounded-[4px] bg-[#18181d]/80 active:bg-amber-700 border-2 border-[#485468] text-white text-xl font-bold shadow-lg touch-none flex items-center justify-center"
            >
              ✊
            </button>
            <button
              type="button"
              aria-label="Jump"
              onPointerDown={(e) => {
                e.preventDefault();
                setTouchKey('jump', true);
              }}
              onPointerUp={() => setTouchKey('jump', false)}
              onPointerCancel={() => setTouchKey('jump', false)}
              onPointerLeave={() => setTouchKey('jump', false)}
              className="w-13 h-13 rounded-[4px] bg-emerald-700/85 active:bg-emerald-500 border-2 border-emerald-950 text-white text-xl font-bold shadow-lg touch-none flex items-center justify-center"
            >
              ▲
            </button>
          </div>
        </>
      )}
    </div>
  );
};
