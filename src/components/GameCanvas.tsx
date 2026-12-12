import React, { useEffect, useRef } from 'react';
import { findSpliceRecipe, ITEMS } from '../game/items';
import { gameAudio } from '../game/audio';
import { OverheadBubble, PlayerProfile, RemotePlayerState, WorldData, WrenchTarget } from '../game/types';

interface GameCanvasProps {
  world: WorldData;
  player: PlayerProfile;
  selectedItemId: string;
  paused: boolean;
  remotePlayers?: RemotePlayerState[];
  chatBubbles?: Record<string, OverheadBubble>;
  playerPosRef?: React.MutableRefObject<{ x: number; y: number; facing: 1 | -1 }>;
  onPositionBroadcast?: (x: number, y: number, facing: 1 | -1) => void;
  onWrenchInspect?: (target: WrenchTarget) => void;
  onPickupWorldDrop?: (dropId: string) => void;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onWorldMutated: (world: WorldData) => void;
  onToast: (msg: string, tone?: 'info' | 'warn' | 'good') => void;
  onHealthChange: (hp: number) => void;
  onRespawnTrigger?: number;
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
  onUpdateProfile,
  onWorldMutated,
  onToast,
  onHealthChange,
  onRespawnTrigger = 0,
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
  const heldKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    worldRef.current = world;
  }, [world]);

  useEffect(() => {
    playerRef.current = player;
  }, [player]);

  useEffect(() => {
    selectedItemRef.current = selectedItemId;
  }, [selectedItemId]);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      heldKeysRef.current.clear();
      simRef.current.mouseDownLeft = false;
      simRef.current.mouseDownRight = false;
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
    py: world.spawnY * TILE_SIZE - 6,
    vx: 0,
    vy: 0,
    w: 24,
    h: 32,
    facing: 1 as 1 | -1,
    onGround: false,
    coyoteTimer: 0,
    jumpBuffer: 0,
    doubleJumpReady: true,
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
    worldDirty: false,
    lastSyncAt: 0,
  });

  // Reset player position when switching worlds or respawning
  useEffect(() => {
    const s = simRef.current;
    s.px = world.spawnX * TILE_SIZE + 6;
    s.py = world.spawnY * TILE_SIZE - 4;
    s.vx = 0;
    s.vy = 0;
    s.hp = 3;
    s.invulnTimer = 0.6;
    s.drops = [];
    s.damageMap.clear();
    onHealthChange(3);
  }, [world.name, world.spawnX, world.spawnY, onRespawnTrigger, onHealthChange]);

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
    let lastPresenceSentAt = 0;
    let lastSentX = -999;
    let lastSentY = -999;
    let lastSentFacing: 1 | -1 = 1;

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

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(320, Math.floor(rect.width * dpr));
      canvas.height = Math.max(240, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
    };

    const updateMousePos = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      simRef.current.mouseX = e.clientX - rect.left;
      simRef.current.mouseY = e.clientY - rect.top;
    };

    const onMouseDown = (e: MouseEvent) => {
      updateMousePos(e);
      if (e.button === 0) simRef.current.mouseDownLeft = true;
      if (e.button === 2) simRef.current.mouseDownRight = true;
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) simRef.current.mouseDownLeft = false;
      if (e.button === 2) simRef.current.mouseDownRight = false;
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('mousemove', updateMousePos);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('contextmenu', onContextMenu);

    const isSolidAt = (w: WorldData, tx: number, ty: number): boolean => {
      if (tx < 0 || ty < 0 || tx >= w.width || ty >= w.height) return true;
      const tileId = w.tiles[ty * w.width + tx];
      if (!tileId || tileId === 'air') return false;
      return Boolean(ITEMS[tileId]?.solid);
    };

    const canEditTile = (w: WorldData, tx: number, ty: number, username: string): boolean => {
      if (w.owner && w.owner !== username && !(w.worldAccess || []).includes(username)) {
        return false;
      }
      for (const lock of w.smallLocks) {
        if (
          lock.owner !== username &&
          !(lock.access || []).includes(username) &&
          Math.abs(lock.x - tx) <= 4 &&
          Math.abs(lock.y - ty) <= 4
        ) {
          return false;
        }
      }
      return true;
    };

    const persistWorldSoon = (w: WorldData) => {
      simRef.current.worldDirty = true;
      onWorldMutated({ ...w });
    };

    const handleTileAction = (tx: number, ty: number, forcePunch: boolean) => {
      const w = worldRef.current;
      const p = playerRef.current;
      const s = simRef.current;

      if (tx < 0 || ty < 0 || tx >= w.width || ty >= w.height) return;

      const activeId = forcePunch ? 'fist' : selectedItemRef.current;
      const idx = ty * w.width + tx;
      const tileId = w.tiles[idx];
      const existingTreeIdx = w.trees.findIndex((t) => t.x === tx && t.y === ty);
      const existingTree = existingTreeIdx >= 0 ? w.trees[existingTreeIdx] : null;

      // 0. WRENCH INSPECTION & LOCK SETTINGS (works on players, locks, trees, and blocks)
      if (activeId === 'wrench' && !forcePunch) {
        s.mouseDownLeft = false;
        const worldMouseX = s.mouseX + s.camX;
        const worldMouseY = s.mouseY + s.camY;

        // Check remote players first
        for (const rp of remotePlayersRef.current) {
          if (Math.hypot(worldMouseX - (rp.x + s.w / 2), worldMouseY - (rp.y + s.h / 2)) <= 28) {
            onWrenchInspectRef.current?.({
              kind: 'player',
              username: rp.username,
              isSelf: false,
              wearables: rp.wearables,
            });
            return;
          }
        }
        // Check self
        if (Math.hypot(worldMouseX - (s.px + s.w / 2), worldMouseY - (s.py + s.h / 2)) <= 28) {
          onWrenchInspectRef.current?.({
            kind: 'player',
            username: p.username,
            isSelf: true,
            wearables: p.wearables,
          });
          return;
        }
        if (tileId === 'world_lock') {
          onWrenchInspectRef.current?.({
            kind: 'world_lock',
            tx,
            ty,
            owner: w.owner,
            access: w.worldAccess || [],
          });
          return;
        }
        if (tileId === 'small_lock') {
          const lock = w.smallLocks.find((l) => l.x === tx && l.y === ty);
          onWrenchInspectRef.current?.({
            kind: 'small_lock',
            tx,
            ty,
            owner: lock?.owner || 'Unknown',
            access: lock?.access || [],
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

      // Check Lock protection
      if (!canEditTile(w, tx, ty, p.username)) {
        s.shakeTimer = 0.14;
        s.shakeIntensity = 3;
        gameAudio.playPunch();
        onToast(
          w.owner && w.owner !== p.username
            ? `World locked by ${w.owner}. Visit WINTER, FARM, or your own world to build!`
            : 'That area is protected by a Small Lock.',
          'warn',
        );
        return;
      }

      s.punchTimer = 0.16;
      s.facing = tx + 0.5 >= playerCenterX ? 1 : -1;

      // 1. PUNCH / HARVEST / BREAK
      if (activeItem.category === 'tool' || forcePunch) {
        // Harvest tree if present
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
            gameAudio.playBreak();
            onToast(`Harvested ${seedItem.name} Tree!`, 'good');
          } else {
            spawnDrop('item', (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, 0, existingTree.seedId);
            spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, '#4ade80', 8, 120);
            gameAudio.playPunch();
          }
          persistWorldSoon(w);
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

        const key = `${tx},${ty}`;
        const prev = s.damageMap.get(key) || { hits: 0, flashUntil: 0 };
        const power = p.wearables.tool === 'golden_pickaxe' ? 2 : 1;
        const nextHits = prev.hits + power;
        const now = performance.now();

        if (nextHits >= blockItem.hardness) {
          s.damageMap.delete(key);
          w.tiles[idx] = 'air';

          // Handle lock removal
          if (tileId === 'world_lock') {
            w.owner = null;
            w.worldLockPos = null;
          } else if (tileId === 'small_lock') {
            w.smallLocks = w.smallLocks.filter((l) => !(l.x === tx && l.y === ty));
          }

          // Drops: block + chance of seed + chance of gems
          spawnDrop('item', (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, 0, tileId);
          if (blockItem.seedId && Math.random() < 0.48) {
            spawnDrop('item', (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, 0, blockItem.seedId);
          }
          const gemChance = tileId === 'gold_block' ? 1 : tileId === 'rock_block' ? 0.55 : 0.34;
          if (Math.random() < gemChance) {
            const gemAmt =
              tileId === 'gold_block'
                ? 8
                : tileId === 'ice_block'
                ? 3
                : tileId === 'rock_block'
                ? 2
                : 1;
            spawnDrop('gem', (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, gemAmt);
          }

          if (tileId === 'gold_block' || tileId === 'world_lock') {
            s.hitstopTimer = 0.04;
            s.shakeTimer = 0.16;
            s.shakeIntensity = 4;
          }
          spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, blockItem.color, 14, 175);
          gameAudio.playBreak();
          persistWorldSoon(w);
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

        // Splicing if there is already a young tree/seed here!
        if (existingTree) {
          if (existingTree.seedId === activeItem.id) {
            onToast('Plant a different seed to splice!', 'info');
            return;
          }
          const recipe = findSpliceRecipe(existingTree.seedId, activeItem.id);
          if (!recipe) {
            onToast(
              `${ITEMS[existingTree.seedId]?.name || 'Seed'} + ${activeItem.name} cannot splice. Check Recipes!`,
              'warn',
            );
            return;
          }
          const resultSeed = ITEMS[recipe.resultSeed];
          existingTree.seedId = recipe.resultSeed;
          existingTree.plantedAt = Date.now();
          existingTree.growDurationMs = resultSeed?.growDurationMs || 9000;

          onUpdateProfile((prev) => {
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
          s.hitstopTimer = 0.045;
          s.shakeTimer = 0.16;
          s.shakeIntensity = 3.5;
          gameAudio.playSplice();
          onToast(
            `Spliced ${resultSeed?.name}! +${recipe.bonusGems} Gems`,
            'good',
          );
          persistWorldSoon(w);
          return;
        }

        // Plant new seed if tile is air and tile below is solid
        if (tileId === 'air' && ty + 1 < w.height && isSolidAt(w, tx, ty + 1)) {
          w.trees.push({
            x: tx,
            y: ty,
            seedId: activeItem.id,
            plantedAt: Date.now(),
            growDurationMs: activeItem.growDurationMs || 6000,
          });
          onUpdateProfile((prev) => ({
            ...prev,
            inventory: {
              ...prev.inventory,
              [activeItem.id]: Math.max(0, (prev.inventory[activeItem.id] || 0) - 1),
            },
          }));
          spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.8) * TILE_SIZE, '#4ade80', 9, 110);
          gameAudio.playPlant();
          persistWorldSoon(w);
        } else {
          onToast('Plant seeds on open air above a solid block.', 'info');
        }
        return;
      }

      // 3. PLACE BLOCKS OR LOCKS
      if (activeItem.category === 'block' || activeItem.category === 'lock') {
        const count = p.inventory[activeItem.id] || 0;
        if (count <= 0 || tileId !== 'air' || existingTree) return;

        // Prevent placing a solid block directly inside the player's body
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

        if (activeItem.id === 'world_lock') {
          if (w.worldLockPos) {
            onToast('This world already has a World Lock!', 'warn');
            return;
          }
          w.owner = p.username;
          w.worldLockPos = { x: tx, y: ty };
          gameAudio.playLock();
          onToast(`World "${w.name}" claimed by ${p.username}!`, 'good');
        } else if (activeItem.id === 'small_lock') {
          w.smallLocks.push({ x: tx, y: ty, owner: p.username });
          gameAudio.playLock();
          onToast('Small Lock placed! 9x9 area protected.', 'good');
        } else {
          gameAudio.playPlace();
        }

        w.tiles[idx] = activeItem.id;
        onUpdateProfile((prev) => ({
          ...prev,
          inventory: {
            ...prev.inventory,
            [activeItem.id]: Math.max(0, (prev.inventory[activeItem.id] || 0) - 1),
          },
        }));
        spawnParticles((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, activeItem.color, 7, 100);
        persistWorldSoon(w);
      }
    };

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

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
          // Continuous held inputs
          const moveLeft = heldKeys.has('KeyA') || heldKeys.has('ArrowLeft');
          const moveRight = heldKeys.has('KeyD') || heldKeys.has('ArrowRight');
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

          // Coyote time & jump buffer
          if (s.onGround) {
            s.coyoteTimer = 0.11;
            s.doubleJumpReady = true;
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
              s.vy = JUMP_VELOCITY;
              s.onGround = false;
              s.coyoteTimer = 0;
              s.jumpBuffer = 0;
              s.squashX = 0.8;
              s.squashY = 1.24;
              gameAudio.playJump(false);
              spawnParticles(s.px + s.w / 2, s.py + s.h, '#e2eef8', 5, 70);
            } else if (p.wearables.wings === 'frost_wings' && s.doubleJumpReady) {
              s.vy = JUMP_VELOCITY * 0.9;
              s.doubleJumpReady = false;
              s.jumpBuffer = 0;
              s.squashX = 0.82;
              s.squashY = 1.2;
              gameAudio.playJump(true);
              spawnParticles(s.px + s.w / 2, s.py + s.h * 0.6, '#bae6fd', 9, 110);
            }
          }

          // Frost Wings gentle glide if holding Space/W while falling
          const holdingJump =
            heldKeys.has('Space') || heldKeys.has('KeyW') || heldKeys.has('ArrowUp');
          const gravityScale =
            p.wearables.wings === 'frost_wings' && holdingJump && s.vy > 0 ? 0.35 : 1;

          s.vy = Math.min(MAX_FALL_SPEED, s.vy + GRAVITY * gravityScale * dt);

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

          // Vertical move + tile collision
          const prevGround = s.onGround;
          s.onGround = false;
          s.py += s.vy * dt;
          const leftCol = Math.floor((s.px + 2) / TILE_SIZE);
          const rightCol = Math.floor((s.px + s.w - 2) / TILE_SIZE);
          if (s.vy >= 0) {
            const footTile = Math.floor((s.py + s.h) / TILE_SIZE);
            for (let tx = leftCol; tx <= rightCol; tx++) {
              if (isSolidAt(w, tx, footTile)) {
                s.py = footTile * TILE_SIZE - s.h - 0.01;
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

          // Hazard (Lava) collision check
          s.invulnTimer = Math.max(0, s.invulnTimer - dt);
          if (s.invulnTimer <= 0) {
            const cxTile = Math.floor((s.px + s.w / 2) / TILE_SIZE);
            const cyTile = Math.floor((s.py + s.h * 0.7) / TILE_SIZE);
            const overlapTile = w.tiles[cyTile * w.width + cxTile];
            if (overlapTile === 'lava_block') {
              s.hp = Math.max(0, s.hp - 1);
              s.invulnTimer = 1.1;
              s.vy = -420;
              s.hitstopTimer = 0.055;
              s.shakeTimer = 0.28;
              s.shakeIntensity = 7;
              spawnParticles(s.px + s.w / 2, s.py + s.h / 2, '#fb923c', 18, 220);
              gameAudio.playHurt();
              onHealthChange(s.hp);
              if (s.hp <= 0) {
                onToast('Ouch! You fell in lava and respawned at the White Door.', 'warn');
              }
            }
          }

          // Squash & stretch recovery
          s.squashX += (1 - s.squashX) * Math.min(1, dt * 14);
          s.squashY += (1 - s.squashY) * Math.min(1, dt * 14);
          s.punchTimer = Math.max(0, s.punchTimer - dt);
          s.actionCooldown = Math.max(0, s.actionCooldown - dt);

          // Handle mouse/keyboard punch or place
          if (s.actionCooldown <= 0 && (s.mouseDownLeft || s.mouseDownRight || punchJustPressed)) {
            if (punchJustPressed) {
              const targetX = Math.floor((s.px + s.w / 2 + s.facing * TILE_SIZE) / TILE_SIZE);
              const targetY = Math.floor((s.py + s.h / 2) / TILE_SIZE);
              handleTileAction(targetX, targetY, true);
              punchJustPressed = false;
            } else {
              const worldMouseX = s.mouseX + s.camX;
              const worldMouseY = s.mouseY + s.camY;
              const tx = Math.floor(worldMouseX / TILE_SIZE);
              const ty = Math.floor(worldMouseY / TILE_SIZE);
              handleTileAction(tx, ty, s.mouseDownRight);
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
            d.x += d.vx * dt;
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
                spawnParticles(d.x, d.y, '#34d399', 8, 110);
                onUpdateProfile((prev) => ({ ...prev, gems: prev.gems + d.gemValue }));
              } else if (d.itemId) {
                const pickedId = d.itemId;
                gameAudio.playPlace();
                onUpdateProfile((prev) => ({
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
              const ownGraceOk = wd.droppedBy !== p.username || nowEpochDrop - wd.droppedAt > 1200;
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
          // Broadcast online presence smoothly (~120ms when moving, ~1800ms idle)
          if (onPositionBroadcastRef.current) {
            const moved =
              Math.abs(s.px - lastSentX) > 2 ||
              Math.abs(s.py - lastSentY) > 2 ||
              s.facing !== lastSentFacing;
            const interval = moved ? 120 : 1800;
            if (now - lastPresenceSentAt >= interval) {
              lastPresenceSentAt = now;
              lastSentX = s.px;
              lastSentY = s.py;
              lastSentFacing = s.facing;
              onPositionBroadcastRef.current(Math.round(s.px), Math.round(s.py), s.facing);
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
          g.addColorStop(0, '#131d36');
          g.addColorStop(0.55, '#274372');
          g.addColorStop(1, '#5882b0');
        } else if (w.theme === 'cavern') {
          g.addColorStop(0, '#191423');
          g.addColorStop(0.6, '#2b223d');
          g.addColorStop(1, '#473659');
        } else if (w.theme === 'sky') {
          g.addColorStop(0, '#1e3a8a');
          g.addColorStop(0.6, '#3b82f6');
          g.addColorStop(1, '#93c5fd');
        } else {
          g.addColorStop(0, '#1e40af');
          g.addColorStop(0.55, '#38bdf8');
          g.addColorStop(1, '#bae6fd');
        }
        cachedSkyGrad = g;
        cachedSkyTheme = w.theme;
        cachedSkyHeight = viewH;
      }
      ctx.fillStyle = cachedSkyGrad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Parallax mountains
      ctx.fillStyle = w.theme === 'winter' ? 'rgba(20, 32, 58, 0.55)' : 'rgba(15, 23, 42, 0.35)';
      ctx.beginPath();
      ctx.moveTo(0, viewH);
      for (let mx = 0; mx <= viewW + 160; mx += 160) {
        const peak = viewH * 0.45 + Math.sin(mx * 0.012 + s.camX * 0.0005) * 55;
        ctx.lineTo(mx - (s.camX * 0.15) % 160, peak);
      }
      ctx.lineTo(viewW, viewH);
      ctx.closePath();
      ctx.fill();

      // Fast rectangle snowfall in winter/sky
      if (w.theme === 'winter' || w.theme === 'sky') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        for (let i = 0; i < s.flakes.length; i++) {
          const f = s.flakes[i];
          const sz = f.r * 1.7;
          ctx.fillRect(f.x, f.y, sz, sz);
        }
      }

      ctx.translate(-Math.round(s.camX + shakeX), -Math.round(s.camY + shakeY));

      const startCol = Math.max(0, Math.floor(s.camX / TILE_SIZE) - 1);
      const endCol = Math.min(w.width - 1, Math.ceil((s.camX + viewW) / TILE_SIZE) + 1);
      const startRow = Math.max(0, Math.floor(s.camY / TILE_SIZE) - 1);
      const endRow = Math.min(w.height - 1, Math.ceil((s.camY + viewH) / TILE_SIZE) + 1);

      // Draw background walls
      for (let ty = startRow; ty <= endRow; ty++) {
        for (let tx = startCol; tx <= endCol; tx++) {
          const bg = w.bgTiles[ty * w.width + tx];
          if (!bg || bg === 'none') continue;
          const x = tx * TILE_SIZE;
          const y = ty * TILE_SIZE;
          ctx.fillStyle = bg === 'wood_bg' ? 'rgba(92, 58, 33, 0.55)' : 'rgba(62, 42, 28, 0.45)';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(0,0,0,0.16)';
          ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        }
      }

      // Draw World Lock aura if claimed
      if (w.worldLockPos) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.04)';
        ctx.fillRect(0, 0, w.width * TILE_SIZE, w.height * TILE_SIZE);
      }

      // Draw foreground tiles
      const nowPerf = performance.now();
      for (let ty = startRow; ty <= endRow; ty++) {
        for (let tx = startCol; tx <= endCol; tx++) {
          const tileId = w.tiles[ty * w.width + tx];
          if (!tileId || tileId === 'air') continue;
          const item = ITEMS[tileId];
          if (!item) continue;

          const x = tx * TILE_SIZE;
          const y = ty * TILE_SIZE;

          if (tileId === 'white_door') {
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(x + 6, y + 2, TILE_SIZE - 12, TILE_SIZE - 2);
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 6, y + 2, TILE_SIZE - 12, TILE_SIZE - 2);
            ctx.fillStyle = '#facc15';
            ctx.beginPath();
            ctx.arc(x + TILE_SIZE - 11, y + TILE_SIZE / 2, 2.2, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }

          if (tileId === 'lava_block') {
            const pulse = Math.sin(nowPerf * 0.006 + tx) * 3;
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(x, y + 4, TILE_SIZE, TILE_SIZE - 4);
            ctx.fillStyle = '#fb923c';
            ctx.fillRect(x, y + 4 + pulse * 0.4, TILE_SIZE, 8);
            ctx.fillStyle = '#fde047';
            ctx.fillRect(x + 6, y + 7, 8, 3);
            continue;
          }

          if (tileId === 'world_lock' || tileId === 'small_lock') {
            // Subtle protection grid around Small Lock
            if (tileId === 'small_lock') {
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
              ctx.lineWidth = 1.5;
              ctx.strokeRect(
                (tx - 4) * TILE_SIZE,
                (ty - 4) * TILE_SIZE,
                9 * TILE_SIZE,
                9 * TILE_SIZE,
              );
            }
            // Lock body
            ctx.fillStyle = tileId === 'world_lock' ? '#f59e0b' : '#cbd5e1';
            ctx.strokeStyle = '#111827';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(x + TILE_SIZE / 2, y + 13, 8, Math.PI, 0);
            ctx.stroke();
            ctx.fillRect(x + 7, y + 13, TILE_SIZE - 14, TILE_SIZE - 16);
            ctx.strokeRect(x + 7, y + 13, TILE_SIZE - 14, TILE_SIZE - 16);
            ctx.fillStyle = tileId === 'world_lock' ? '#38bdf8' : '#1e293b';
            ctx.fillRect(x + 15, y + 18, 6, 8);
            continue;
          }

          // Standard blocks
          ctx.fillStyle = item.color;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

          // Top cap / pattern
          if (tileId === 'dirt_block' || tileId === 'snow_block') {
            const airAbove = ty > 0 && w.tiles[(ty - 1) * w.width + tx] === 'air';
            if (airAbove) {
              ctx.fillStyle = item.accentColor;
              ctx.fillRect(x, y, TILE_SIZE, 8);
            }
          } else if (tileId === 'wood_block') {
            ctx.fillStyle = item.accentColor;
            ctx.fillRect(x, y + 11, TILE_SIZE, 2);
            ctx.fillRect(x, y + 24, TILE_SIZE, 2);
          } else if (tileId === 'brick_block') {
            ctx.fillStyle = item.accentColor;
            ctx.fillRect(x, y + 17, TILE_SIZE, 2);
            ctx.fillRect(x + 17, y, 2, 18);
            ctx.fillRect(x + 8, y + 18, 2, 18);
          } else if (tileId === 'glass_block') {
            ctx.fillStyle = 'rgba(255,255,255,0.45)';
            ctx.fillRect(x + 4, y + 4, 8, 2);
            ctx.fillRect(x + 4, y + 6, 2, 8);
          } else if (tileId === 'gold_block' || tileId === 'ice_block') {
            ctx.fillStyle = item.accentColor;
            ctx.fillRect(x + 5, y + 5, 10, 5);
          } else if (tileId === 'rock_block') {
            ctx.fillStyle = item.accentColor;
            ctx.fillRect(x + 6, y + 8, 7, 5);
            ctx.fillRect(x + 20, y + 20, 8, 6);
          }

          ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

          // Hit flash & damage cracks
          const dmg = s.damageMap.get(`${tx},${ty}`);
          if (dmg) {
            if (dmg.flashUntil > nowPerf) {
              ctx.fillStyle = 'rgba(255,255,255,0.45)';
              ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            }
            const pct = dmg.hits / Math.max(1, item.hardness);
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + 6, y + 6);
            ctx.lineTo(x + 18, y + 16);
            if (pct > 0.45) {
              ctx.lineTo(x + 28, y + 10);
              ctx.moveTo(x + 18, y + 16);
              ctx.lineTo(x + 14, y + 30);
            }
            ctx.stroke();
          }
        }
      }

      // Draw planted Trees
      const nowEpoch = Date.now();
      for (const tree of w.trees) {
        if (tree.x < startCol - 1 || tree.x > endCol + 1) continue;
        const seedItem = ITEMS[tree.seedId];
        if (!seedItem) continue;
        const progress = Math.min(1, Math.max(0, (nowEpoch - tree.plantedAt) / tree.growDurationMs));
        const tx = tree.x * TILE_SIZE;
        const ty = tree.y * TILE_SIZE;
        const sway = Math.sin(nowPerf * 0.003 + tree.x) * (progress * 2);

        if (progress < 0.35) {
          // Tiny sapling
          ctx.fillStyle = seedItem.color;
          ctx.fillRect(tx + 15, ty + 24, 6, 12);
          ctx.fillStyle = seedItem.accentColor;
          ctx.beginPath();
          ctx.arc(tx + 18 + sway, ty + 22, 6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Trunk + canopy
          const trunkH = 14 + progress * 14;
          ctx.fillStyle = '#7c4e2d';
          ctx.fillRect(tx + 14, ty + TILE_SIZE - trunkH, 8, trunkH);
          const radius = 10 + progress * 7;
          ctx.fillStyle = seedItem.color;
          ctx.beginPath();
          ctx.arc(tx + 18 + sway, ty + TILE_SIZE - trunkH, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Ripe fruit / block buds
          if (progress >= 1) {
            ctx.fillStyle = seedItem.accentColor;
            ctx.fillRect(tx + 11 + sway, ty + TILE_SIZE - trunkH - 6, 6, 6);
            ctx.fillRect(tx + 20 + sway, ty + TILE_SIZE - trunkH + 1, 6, 6);
            // Sparkle indicator
            if (Math.floor(nowPerf / 350 + tree.x) % 2 === 0) {
              ctx.fillStyle = '#fef08a';
              ctx.fillRect(tx + 16 + sway, ty + TILE_SIZE - trunkH - radius - 5, 4, 4);
            }
          }
        }
      }

      // Draw dropped Gems & Items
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
          ctx.fillStyle = gemColor;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y - 8 + bob);
          ctx.lineTo(d.x + 7, d.y + bob);
          ctx.lineTo(d.x, d.y + 8 + bob);
          ctx.lineTo(d.x - 7, d.y + bob);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (d.itemId && ITEMS[d.itemId]) {
          const it = ITEMS[d.itemId];
          ctx.fillStyle = it.color;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          if (it.category === 'seed') {
            ctx.beginPath();
            ctx.arc(d.x, d.y + bob, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillRect(d.x - 7, d.y - 7 + bob, 14, 14);
            ctx.strokeRect(d.x - 7, d.y - 7 + bob, 14, 14);
          }
        }
      }

      // Draw Shared Multiplayer Dropped Items
      if (Array.isArray(w.droppedItems)) {
        for (let idx = 0; idx < w.droppedItems.length; idx++) {
          const wd = w.droppedItems[idx];
          const it = ITEMS[wd.itemId];
          if (!it) continue;
          const bob = Math.sin(nowPerf * 0.007 + idx) * 2.5;
          ctx.fillStyle = it.color;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          if (it.category === 'seed') {
            ctx.beginPath();
            ctx.arc(wd.x, wd.y + bob, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillRect(wd.x - 8, wd.y - 8 + bob, 16, 16);
            ctx.strokeRect(wd.x - 8, wd.y - 8 + bob, 16, 16);
          }
          if (wd.count > 1) {
            ctx.font = '700 10px JetBrains Mono, monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#0f172a';
            ctx.fillText(`${wd.count}`, wd.x + 1, wd.y - 11 + bob);
            ctx.fillStyle = '#fef08a';
            ctx.fillText(`${wd.count}`, wd.x, wd.y - 12 + bob);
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

      // Draw Target Cursor Highlight
      const hoverTx = Math.floor((s.mouseX + s.camX) / TILE_SIZE);
      const hoverTy = Math.floor((s.mouseY + s.camY) / TILE_SIZE);
      const playerCenterX = (s.px + s.w / 2) / TILE_SIZE;
      const playerCenterY = (s.py + s.h / 2) / TILE_SIZE;
      const isWrenchSelected = selectedItemRef.current === 'wrench';
      if (
        hoverTx >= 0 &&
        hoverTy >= 0 &&
        hoverTx < w.width &&
        hoverTy < w.height &&
        (isWrenchSelected ||
          Math.hypot(hoverTx + 0.5 - playerCenterX, hoverTy + 0.5 - playerCenterY) <= REACH_TILES)
      ) {
        const treeAtHover = w.trees.find((t) => t.x === hoverTx && t.y === hoverTy);
        const sel = ITEMS[selectedItemRef.current];
        const canSpliceHere =
          sel?.category === 'seed' &&
          treeAtHover &&
          Boolean(findSpliceRecipe(treeAtHover.seedId, sel.id));

        ctx.strokeStyle = isWrenchSelected
          ? '#38bdf8'
          : canSpliceHere
          ? '#facc15'
          : 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = canSpliceHere ? 3 : 2;
        ctx.strokeRect(hoverTx * TILE_SIZE + 1, hoverTy * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      }

      // Draw Remote Online Players with smooth interpolation
      const activeRemoteIds = new Set<string>();
      for (const rp of remotePlayersRef.current) {
        activeRemoteIds.add(rp.id);
        const cur = remoteLerp.get(rp.id) || { x: rp.x, y: rp.y };
        cur.x += (rp.x - cur.x) * Math.min(1, dt * 14);
        cur.y += (rp.y - cur.y) * Math.min(1, dt * 14);
        remoteLerp.set(rp.id, cur);

        ctx.save();
        ctx.translate(cur.x + s.w / 2, cur.y + s.h);

        if (rp.wearables.wings === 'frost_wings') {
          const flap = Math.sin(nowPerf * 0.012) * 4;
          ctx.fillStyle = '#93c5fd';
          ctx.strokeStyle = '#1e3a8a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-rp.facing * 4, -22);
          ctx.lineTo(-rp.facing * 20, -32 + flap);
          ctx.lineTo(-rp.facing * 16, -14 + flap * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = '#334155';
        ctx.fillRect(-8, -9, 6, 9);
        ctx.fillRect(2, -9, 6, 9);

        ctx.fillStyle = '#10b981';
        ctx.fillRect(-9, -22, 18, 14);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-9, -22, 18, 14);

        ctx.fillStyle = '#fbd3b6';
        ctx.fillRect(-9, -34, 18, 13);
        ctx.strokeRect(-9, -34, 18, 13);

        const rEyeOffset = rp.facing * 3;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-3 + rEyeOffset, -30, 3, 4);
        ctx.fillRect(3 + rEyeOffset, -30, 3, 4);

        if (rp.wearables.hat === 'winter_crown') {
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(-9, -34);
          ctx.lineTo(-9, -42);
          ctx.lineTo(-3, -37);
          ctx.lineTo(0, -44);
          ctx.lineTo(3, -37);
          ctx.lineTo(9, -42);
          ctx.lineTo(9, -34);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = '#fbd3b6';
        ctx.fillRect(rp.facing * 6, -20, 7, 6);
        ctx.strokeRect(rp.facing * 6, -20, 7, 6);

        if (rp.wearables.tool === 'golden_pickaxe') {
          ctx.fillStyle = '#78350f';
          ctx.fillRect(rp.facing * 10, -27, 3, 14);
          ctx.fillStyle = '#facc15';
          ctx.fillRect(rp.facing * 7, -29, 10, 4);
        }
        ctx.restore();

        ctx.font = '600 12px Fredoka, Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fillText(rp.username, cur.x + s.w / 2 + 1, cur.y - 12);
        ctx.fillStyle = w.owner === rp.username ? '#fde047' : '#a7f3d0';
        ctx.fillText(rp.username, cur.x + s.w / 2, cur.y - 13);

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
        const footX = s.px + s.w / 2;
        const footY = s.py + s.h;
        ctx.translate(footX, footY);
        ctx.scale(s.squashX, s.squashY);

        // Frost Wings behind body
        if (p.wearables.wings === 'frost_wings') {
          const flap = Math.sin(nowPerf * 0.012) * 4;
          ctx.fillStyle = '#93c5fd';
          ctx.strokeStyle = '#1e3a8a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-s.facing * 4, -22);
          ctx.lineTo(-s.facing * 20, -32 + flap);
          ctx.lineTo(-s.facing * 16, -14 + flap * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Legs
        const stride = s.vx !== 0 && s.onGround ? Math.sin(s.walkPhase) * 4 : 0;
        ctx.fillStyle = '#334155';
        ctx.fillRect(-8 + stride, -9, 6, 9);
        ctx.fillRect(2 - stride, -9, 6, 9);

        // Torso
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(-9, -22, 18, 14);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-9, -22, 18, 14);

        // Head
        ctx.fillStyle = '#fbd3b6';
        ctx.fillRect(-9, -34, 18, 13);
        ctx.strokeRect(-9, -34, 18, 13);

        // Eyes
        const eyeOffset = s.facing * 3;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-3 + eyeOffset, -30, 3, 4);
        ctx.fillRect(3 + eyeOffset, -30, 3, 4);

        // Winter Crown
        if (p.wearables.hat === 'winter_crown') {
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(-9, -34);
          ctx.lineTo(-9, -42);
          ctx.lineTo(-3, -37);
          ctx.lineTo(0, -44);
          ctx.lineTo(3, -37);
          ctx.lineTo(9, -42);
          ctx.lineTo(9, -34);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Punching Arm / Golden Pickaxe
        const punchExtend = s.punchTimer > 0 ? s.facing * 9 : 0;
        ctx.fillStyle = '#fbd3b6';
        ctx.fillRect(s.facing * 6 + punchExtend, -20, 7, 6);
        ctx.strokeRect(s.facing * 6 + punchExtend, -20, 7, 6);

        if (p.wearables.tool === 'golden_pickaxe') {
          ctx.fillStyle = '#78350f';
          ctx.fillRect(s.facing * 10 + punchExtend, -27, 3, 14);
          ctx.fillStyle = '#facc15';
          ctx.fillRect(s.facing * 7 + punchExtend, -29, 10, 4);
        }

        ctx.restore();

        // Player Name Tag
        ctx.font = '600 12px Fredoka, Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fillText(p.username, s.px + s.w / 2 + 1, s.py - 12);
        ctx.fillStyle = w.owner === p.username ? '#fde047' : '#ffffff';
        ctx.fillText(p.username, s.px + s.w / 2, s.py - 13);

        const myBubble = chatBubblesRef.current[p.username.toLowerCase()];
        if (myBubble && Date.now() < myBubble.until) {
          drawBubble(s.px + s.w / 2, s.py - 24, myBubble);
        }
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

      ctx.restore();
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
    };
  }, [onHealthChange, onToast, onUpdateProfile, onWorldMutated]);

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden select-none">
      <canvas ref={canvasRef} className="block w-full h-full cursor-crosshair" />
    </div>
  );
};
