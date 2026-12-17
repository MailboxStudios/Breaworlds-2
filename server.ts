import dotenv from 'dotenv';
dotenv.config({ override: true });
import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'breaworlds_store.json');

export interface PlayerProfile {
  username: string;
  email: string;
  gems: number;
  skinColor?: string;
  clanId?: string | null;
  clanTag?: string | null;
  clanName?: string | null;
  inventory: Record<string, number>;
  wearables: {
    hat: string | null;
    wings: string | null;
    tool: string | null;
  };
  discoveredSplices: string[];
  createdAt: string;
}

function sanitizeSkinColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(cleaned) ? cleaned : undefined;
}

type ClanRole = 'leader' | 'officer' | 'member';

interface ClanMember {
  username: string;
  role: ClanRole;
  joinedAt: string;
}

interface StoredClan {
  id: string;
  tag: string;
  name: string;
  leader: string;
  description: string;
  members: ClanMember[];
  createdAt: string;
  updatedAt: string;
}

interface StoredAccount {
  username: string;
  email: string;
  passwordHash: string | null;
  salt: string;
  studioGemBonusApplied?: boolean;
  profile: PlayerProfile;
}

const STUDIO_GEM_BONUS_ACCOUNTS = new Set(['mailbox', 'bitdawn']);
const STUDIO_GEM_BONUS_AMOUNT = 1000000;
const STARTER_GEMS = 200;
const INVISIBLE_OWNED_WORLDS: Record<string, 'Mailbox' | 'Bitdawn'> = {
  MAILBOX: 'Mailbox',
  TEST: 'Mailbox',
  FARM: 'Mailbox',
  WINTER: 'Mailbox',
  PARKOUR: 'Mailbox',
  BREAWORLDS: 'Bitdawn',
  TUTORIAL: 'Bitdawn',
  BITDAWN: 'Bitdawn',
  START: 'Bitdawn',
  TRADE: 'Bitdawn',
  SANDBOX: 'Bitdawn',
};

function getStudioPasswordFromEnv(key: string): string | null {
  if (key === 'mailbox') {
    const val = process.env.MAILBOX_PASSWORD?.trim();
    return val ? val : null;
  }
  if (key === 'bitdawn') {
    const val = process.env.BITDAWN_PASSWORD?.trim();
    return val ? val : null;
  }
  return null;
}

interface PlantedTree {
  x: number;
  y: number;
  seedId: string;
  plantedAt: number;
  growDurationMs: number;
}

interface WorldDropItem {
  id: string;
  itemId: string;
  count: number;
  x: number;
  y: number;
  droppedBy: string;
  droppedAt: number;
}

interface VendingMachineData {
  owner: string;
  itemId: string | null;
  stock: number;
  currency?: 'world_lock' | 'titanium_lock';
  priceLocks?: number;
  earnedWorldLocks?: number;
  earnedTitaniumLocks?: number;
  priceGems?: number;
}

interface StoredWorld {
  name: string;
  width: number;
  height: number;
  tiles: string[];
  bgTiles: string[];
  trees: PlantedTree[];
  owner: string | null;
  worldLockPos: { x: number; y: number } | null;
  worldLockId?: string | null;
  invisibleLock?: boolean;
  worldAccess?: string[];
  worldClanAccess?: string[];
  smallLocks: Array<{
    x: number;
    y: number;
    owner: string;
    access?: string[];
    clanAccess?: string[];
    lockId?: string;
    radius?: number;
  }>;
  droppedItems?: WorldDropItem[];
  vendingMachines?: Record<string, VendingMachineData>;
  signs?: Record<string, string>;
  spawnX: number;
  spawnY: number;
  theme: 'winter' | 'meadow' | 'cavern' | 'sky';
  updatedAt: string;
}

interface BannedUserRecord {
  username: string;
  reason: string;
  bannedBy: string;
  bannedAt: number;
}

interface MutedUserRecord {
  username: string;
  until: number;
  mutedBy: string;
}

interface StoreData {
  accounts: Record<string, StoredAccount>;
  sessions: Record<string, string>;
  worlds: Record<string, StoredWorld>;
  clans?: Record<string, StoredClan>;
  bannedUsers?: Record<string, BannedUserRecord>;
  mutedUsers?: Record<string, MutedUserRecord>;
}

const WORLD_WIDTH = 60;
const WORLD_HEIGHT = 32;

function defaultStarterInventory(): Record<string, number> {
  return {
    fist: 1,
    dirt_block: 24,
    snow_block: 12,
    wood_block: 8,
    dirt_seed: 6,
    snow_seed: 4,
    rock_seed: 3,
    small_lock: 1,
  };
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function createInitialWorld(rawName: string): StoredWorld {
  const name = rawName.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
  const tiles = new Array<string>(WORLD_WIDTH * WORLD_HEIGHT).fill('air');
  const bgTiles = new Array<string>(WORLD_WIDTH * WORLD_HEIGHT).fill('none');
  const trees: PlantedTree[] = [];

  const isWinter =
    name === 'WINTER' ||
    name === 'START' ||
    name === 'MAILBOX' ||
    name.includes('SNOW') ||
    name.includes('ICE');
  const isParkour = name === 'PARKOUR';
  const isFarm = name === 'FARM';
  const isTrade = name === 'TRADE';
  const isSky = isParkour || name === 'BITDAWN' || name === 'BREAWORLDS';

  const theme: StoredWorld['theme'] = isWinter
    ? 'winter'
    : isSky
    ? 'sky'
    : isTrade
    ? 'cavern'
    : 'meadow';

  const surfaceY = 20;
  const spawnX = 8;
  const spawnY = surfaceY - 1;

  // Deterministic pseudo-random helper seeded by world name
  let seed = 0;
  for (let i = 0; i < name.length; i++) {
    seed = (seed * 31 + name.charCodeAt(i)) >>> 0;
  }
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let x = 0; x < WORLD_WIDTH; x++) {
      const idx = y * WORLD_WIDTH + x;
      if (y === WORLD_HEIGHT - 1) {
        tiles[idx] = 'bedrock';
        bgTiles[idx] = 'dirt_bg';
      } else if (y >= surfaceY) {
        bgTiles[idx] = 'dirt_bg';
        if (y === surfaceY) {
          tiles[idx] = isWinter ? 'snow_block' : isTrade ? 'brick_block' : 'dirt_block';
        } else if (y >= WORLD_HEIGHT - 4) {
          if (y === WORLD_HEIGHT - 2 && nextRand() < 0.14 && Math.abs(x - spawnX) > 6) {
            tiles[idx] = 'lava_block';
          } else {
            tiles[idx] = 'rock_block';
          }
        } else {
          const r = nextRand();
          if (r < 0.14) tiles[idx] = 'rock_block';
          else if (isWinter && r < 0.24) tiles[idx] = 'ice_block';
          else tiles[idx] = 'dirt_block';
        }
      }
    }
  }

  // Place White Door spawn portal & bedrock base under it
  tiles[spawnY * WORLD_WIDTH + spawnX] = 'white_door';
  tiles[(spawnY + 1) * WORLD_WIDTH + spawnX] = 'bedrock';

  if (isParkour) {
    // Floating sky platforms & lava pit
    for (let x = 12; x < WORLD_WIDTH - 4; x++) {
      tiles[surfaceY * WORLD_WIDTH + x] = 'lava_block';
    }
    const platforms = [
      { x: 13, y: 17, w: 3, block: 'snow_block' },
      { x: 18, y: 15, w: 3, block: 'ice_block' },
      { x: 24, y: 13, w: 3, block: 'wood_block' },
      { x: 30, y: 15, w: 3, block: 'brick_block' },
      { x: 36, y: 12, w: 4, block: 'ice_block' },
      { x: 43, y: 10, w: 4, block: 'gold_block' },
      { x: 50, y: 13, w: 5, block: 'snow_block' },
    ];
    for (const p of platforms) {
      for (let dx = 0; dx < p.w; dx++) {
        tiles[p.y * WORLD_WIDTH + p.x + dx] = p.block;
      }
    }
    trees.push({
      x: 52,
      y: 12,
      seedId: 'gem_seed',
      plantedAt: Date.now() - 20000,
      growDurationMs: 10000,
    });
  } else if (isFarm) {
    // Rows of ready-to-harvest trees
    for (let x = 14; x <= 44; x += 4) {
      tiles[(surfaceY - 3) * WORLD_WIDTH + x] = 'dirt_block';
      tiles[(surfaceY - 3) * WORLD_WIDTH + x + 1] = 'dirt_block';
      trees.push({
        x,
        y: surfaceY - 4,
        seedId: x % 8 === 0 ? 'timber_seed' : 'dirt_seed',
        plantedAt: Date.now() - 15000,
        growDurationMs: 7000,
      });
    }
  } else if (isTrade) {
    // Cozy trading plaza with display pillars and glass arch
    for (let x = 14; x <= 26; x++) {
      tiles[(surfaceY - 5) * WORLD_WIDTH + x] = 'wood_block';
    }
    for (let y = surfaceY - 4; y < surfaceY; y++) {
      bgTiles[y * WORLD_WIDTH + 14] = 'wood_bg';
      bgTiles[y * WORLD_WIDTH + 26] = 'wood_bg';
    }
    tiles[(surfaceY - 1) * WORLD_WIDTH + 20] = 'gold_block';
  } else {
    // Cozy starter cabin & winter trees in START / WINTER / custom worlds
    for (let x = 16; x <= 23; x++) {
      tiles[(surfaceY - 5) * WORLD_WIDTH + x] = 'wood_block';
      for (let y = surfaceY - 4; y < surfaceY; y++) {
        bgTiles[y * WORLD_WIDTH + x] = 'wood_bg';
      }
    }
    for (let y = surfaceY - 4; y < surfaceY; y++) {
      if (y < surfaceY - 2) {
        tiles[y * WORLD_WIDTH + 16] = 'wood_block';
        tiles[y * WORLD_WIDTH + 23] = 'wood_block';
      }
    }
    tiles[(surfaceY - 3) * WORLD_WIDTH + 19] = 'glass_block';
    tiles[(surfaceY - 3) * WORLD_WIDTH + 20] = 'glass_block';
    tiles[(surfaceY - 6) * WORLD_WIDTH + 17] = isWinter ? 'snow_block' : 'brick_block';
    tiles[(surfaceY - 6) * WORLD_WIDTH + 18] = isWinter ? 'snow_block' : 'brick_block';
    tiles[(surfaceY - 6) * WORLD_WIDTH + 19] = isWinter ? 'snow_block' : 'brick_block';
    tiles[(surfaceY - 6) * WORLD_WIDTH + 20] = isWinter ? 'snow_block' : 'brick_block';
    tiles[(surfaceY - 6) * WORLD_WIDTH + 21] = isWinter ? 'snow_block' : 'brick_block';
    tiles[(surfaceY - 6) * WORLD_WIDTH + 22] = isWinter ? 'snow_block' : 'brick_block';

    // Some starter trees & floating blocks
    trees.push({
      x: 28,
      y: surfaceY - 1,
      seedId: isWinter ? 'snow_seed' : 'dirt_seed',
      plantedAt: Date.now() - 15000,
      growDurationMs: 6000,
    });
    trees.push({
      x: 34,
      y: surfaceY - 1,
      seedId: 'rock_seed',
      plantedAt: Date.now() - 15000,
      growDurationMs: 8000,
    });
    tiles[(surfaceY - 4) * WORLD_WIDTH + 38] = isWinter ? 'ice_block' : 'brick_block';
    tiles[(surfaceY - 4) * WORLD_WIDTH + 39] = isWinter ? 'ice_block' : 'brick_block';
    tiles[(surfaceY - 4) * WORLD_WIDTH + 40] = isWinter ? 'ice_block' : 'brick_block';
  }

  const invisibleOwner = INVISIBLE_OWNED_WORLDS[name] || null;
  return {
    name,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    tiles,
    bgTiles,
    trees,
    owner: invisibleOwner || (name === 'TRADE' ? 'Bitdawn' : null),
    worldLockPos: invisibleOwner
      ? null
      : name === 'TRADE'
      ? { x: spawnX + 2, y: surfaceY - 1 }
      : null,
    worldLockId: null,
    invisibleLock: Boolean(invisibleOwner),
    smallLocks: [],
    spawnX,
    spawnY,
    theme,
    updatedAt: new Date().toISOString(),
  };
}

let store: StoreData = {
  accounts: {},
  sessions: {},
  worlds: {},
  clans: {},
  bannedUsers: {},
  mutedUsers: {},
};

async function loadStore(): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoreData;
    store = {
      accounts: parsed.accounts || {},
      sessions: parsed.sessions || {},
      worlds: parsed.worlds || {},
      clans: parsed.clans || {},
      bannedUsers: parsed.bannedUsers || {},
      mutedUsers: parsed.mutedUsers || {},
    };
  } catch {
    store = {
      accounts: {},
      sessions: {},
      worlds: {},
      clans: {},
      bannedUsers: {},
      mutedUsers: {},
    };
  }

  const starterNames = [
    'START',
    'WINTER',
    'SANDBOX',
    'TEST',
    'FARM',
    'TRADE',
    'PARKOUR',
    'MAILBOX',
    'BREAWORLDS',
    'TUTORIAL',
    'BITDAWN',
  ];
  let dirty = false;
  for (const w of starterNames) {
    if (!store.worlds[w]) {
      store.worlds[w] = createInitialWorld(w);
      dirty = true;
    }
  }
  for (const [wName, studioOwner] of Object.entries(INVISIBLE_OWNED_WORLDS)) {
    const w = store.worlds[wName];
    if (w) {
      if (w.owner !== studioOwner || !w.invisibleLock || w.worldLockPos !== null) {
        w.owner = studioOwner;
        w.invisibleLock = true;
        w.worldLockPos = null;
        w.worldLockId = null;
        dirty = true;
      }
    }
  }
  for (const key of STUDIO_GEM_BONUS_ACCOUNTS) {
    const displayName = key === 'mailbox' ? 'Mailbox' : 'Bitdawn';
    const envPw = getStudioPasswordFromEnv(key);
    let acc = store.accounts[key];
    if (!acc) {
      const salt = crypto.randomBytes(16).toString('hex');
      acc = {
        username: displayName,
        email: `${key}@bitdawn.local`,
        passwordHash: envPw ? hashPassword(envPw, salt) : null,
        salt,
        studioGemBonusApplied: true,
        profile: {
          username: displayName,
          email: `${key}@bitdawn.local`,
          gems: STUDIO_GEM_BONUS_AMOUNT,
          inventory: defaultStarterInventory(),
          wearables: { hat: null, wings: null, tool: null },
          discoveredSplices: [],
          createdAt: new Date().toISOString(),
        },
      };
      store.accounts[key] = acc;
      dirty = true;
    } else {
      if (!acc.studioGemBonusApplied || (acc.profile.gems || 0) < STUDIO_GEM_BONUS_AMOUNT) {
        acc.profile.gems = Math.max(acc.profile.gems || 0, STUDIO_GEM_BONUS_AMOUNT);
        acc.studioGemBonusApplied = true;
        dirty = true;
      }
      if (envPw) {
        acc.passwordHash = hashPassword(envPw, acc.salt);
        dirty = true;
      }
    }
  }
  if (dirty) {
    await saveStore();
  }
}

let saveQueue: Promise<void> = Promise.resolve();
let saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;

function saveStore(): Promise<void> {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
  saveQueue = saveQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(STORE_PATH, JSON.stringify(store), 'utf8');
  });
  return saveQueue;
}

function scheduleSaveStore(delayMs = 120): void {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
  }
  saveDebounceTimer = setTimeout(() => {
    saveDebounceTimer = null;
    void saveStore();
  }, delayMs);
}

function issueToken(username: string): string {
  const token = crypto.randomBytes(24).toString('hex');
  store.sessions[token] = username.toLowerCase();
  return token;
}

function getAuthAccount(req: express.Request): StoredAccount | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  const key = store.sessions[token];
  if (!key) return null;
  return store.accounts[key] || null;
}

function isModAccount(account: StoredAccount | null): boolean {
  if (!account) return false;
  return STUDIO_GEM_BONUS_ACCOUNTS.has(account.username.toLowerCase());
}

function getPlayerClan(username?: string | null): StoredClan | null {
  if (!username || !store.clans) return null;
  const low = username.toLowerCase();
  for (const clan of Object.values(store.clans)) {
    if (clan.members.some((m) => m.username.toLowerCase() === low)) {
      return clan;
    }
  }
  return null;
}

function withClanFields(profile: PlayerProfile): PlayerProfile {
  const clan = getPlayerClan(profile.username);
  return {
    ...profile,
    clanId: clan ? clan.id : null,
    clanTag: clan ? clan.tag : null,
    clanName: clan ? clan.name : null,
  };
}

function hasClanAccessList(clanAccess: string[] | undefined, username?: string | null): boolean {
  if (!username || !Array.isArray(clanAccess) || clanAccess.length === 0) return false;
  const clan = getPlayerClan(username);
  if (!clan) return false;
  return clanAccess.some((cid) => cid.toLowerCase() === clan.id.toLowerCase());
}

function hasWorldClanAccess(world: StoredWorld | undefined | null, username?: string | null): boolean {
  return hasClanAccessList(world?.worldClanAccess, username);
}

const AREA_LOCK_RADIUS: Record<string, number> = {
  small_lock: 4,
  medium_lock: 8,
  huge_lock: 14,
  vending_lock: 0,
};

function isAreaLockId(id: string): boolean {
  return id === 'small_lock' || id === 'medium_lock' || id === 'huge_lock' || id === 'vending_lock';
}

function resolveEffectiveActor(req: express.Request, bodyUsername?: unknown): {
  username: string;
  account: StoredAccount | null;
  isMod: boolean;
  canClaimRegisteredName: boolean;
} {
  const authAcc = getAuthAccount(req);
  if (authAcc) {
    return {
      username: authAcc.username,
      account: authAcc,
      isMod: isModAccount(authAcc),
      canClaimRegisteredName: true,
    };
  }
  const raw = typeof bodyUsername === 'string' ? bodyUsername.trim().slice(0, 24) : '';
  const username = raw || 'Guest';
  // Unauthenticated guests cannot claim access privileges belonging to a registered account
  const impersonating = Boolean(store.accounts[username.toLowerCase()]);
  return {
    username,
    account: null,
    isMod: false,
    canClaimRegisteredName: !impersonating,
  };
}

function canEditWorldTile(
  world: StoredWorld,
  tx: number,
  ty: number,
  username: string,
  isMod: boolean,
  canUseUserName = true,
): boolean {
  if (isMod) return true;
  const lowUser = canUseUserName ? username.toLowerCase() : '';
  if (world.invisibleLock || world.worldLockPos || world.owner) {
    const ownerMatch = Boolean(lowUser && world.owner && world.owner.toLowerCase() === lowUser);
    const accessMatch = Boolean(
      lowUser && (world.worldAccess || []).some((u) => u.toLowerCase() === lowUser),
    );
    const clanMatch = canUseUserName && hasWorldClanAccess(world, username);
    if (!ownerMatch && !accessMatch && !clanMatch) {
      return false;
    }
  }
  for (const lock of world.smallLocks || []) {
    const radius = lock.radius ?? 4;
    if (Math.abs(lock.x - tx) <= radius && Math.abs(lock.y - ty) <= radius) {
      const lockOwner = Boolean(lowUser && lock.owner.toLowerCase() === lowUser);
      const lockAccess = Boolean(
        lowUser && (lock.access || []).some((u) => u.toLowerCase() === lowUser),
      );
      const lockClan = canUseUserName && hasClanAccessList(lock.clanAccess, username);
      if (!lockOwner && !lockAccess && !lockClan) {
        return false;
      }
    }
  }
  return true;
}

async function startServer() {
  await loadStore();

  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '2mb' }));
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.setHeader('Vary', 'Origin');
    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get(['/api/health', '/api/ping'], (_req, res) => {
    res.json({
      status: 'online',
      service: 'Breaworlds 2 Account & World Service',
      version: '1.0.0 Beta',
      ts: Date.now(),
    });
  });

  app.post('/api/register', async (req, res) => {
    const usernameRaw = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const passwordRaw = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!/^[A-Za-z0-9_]{3,20}$/.test(usernameRaw)) {
      res.status(400).json({ error: 'Name must be 3-20 characters (letters, numbers, underscore).' });
      return;
    }
    if (!emailRaw || !emailRaw.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const key = usernameRaw.toLowerCase();
    if (STUDIO_GEM_BONUS_ACCOUNTS.has(key)) {
      res.status(403).json({
        error: 'That studio account is reserved. Use the Login tab with your account password.',
      });
      return;
    }
    if (store.accounts[key]) {
      res.status(409).json({ error: 'That player name is already registered. Try logging in!' });
      return;
    }

    const trimmedPassword = passwordRaw.trim();
    const generatedPassword =
      trimmedPassword.length >= 4 ? null : `BW-${crypto.randomBytes(5).toString('hex')}`;
    const effectivePassword = generatedPassword ?? trimmedPassword;

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(effectivePassword, salt);

    const regSkinColor = sanitizeSkinColor(req.body?.skinColor);
    const profile: PlayerProfile = {
      username: usernameRaw,
      email: emailRaw,
      gems: STARTER_GEMS,
      ...(regSkinColor ? { skinColor: regSkinColor } : {}),
      inventory: defaultStarterInventory(),
      wearables: { hat: null, wings: null, tool: null },
      discoveredSplices: [],
      createdAt: new Date().toISOString(),
    };

    store.accounts[key] = {
      username: usernameRaw,
      email: emailRaw,
      passwordHash,
      salt,
      studioGemBonusApplied: false,
      profile,
    };

    const accessToken = issueToken(usernameRaw);
    await saveStore();

    res.status(201).json({
      message: generatedPassword
        ? `Account "${usernameRaw}" created! Save your random password token: ${generatedPassword}`
        : `Account "${usernameRaw}" created! Ready to enter Breaworlds 2.`,
      username: usernameRaw,
      generatedPassword,
      accessToken,
      player: profile,
    });
  });

  app.post('/api/login', async (req, res) => {
    const usernameRaw = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const passwordRaw = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!usernameRaw || !passwordRaw) {
      res.status(400).json({ error: 'Enter both your player name and password.' });
      return;
    }

    const key = usernameRaw.toLowerCase();
    const ban = store.bannedUsers?.[key];
    if (ban) {
      res.status(403).json({
        error: `Account is banned by ${ban.bannedBy}: ${ban.reason}`,
      });
      return;
    }
    const account = store.accounts[key];
    if (!account) {
      res.status(401).json({ error: 'Account not found. Register a new account first.' });
      return;
    }

    if (STUDIO_GEM_BONUS_ACCOUNTS.has(key)) {
      const envPw = getStudioPasswordFromEnv(key);
      if (!envPw && account.passwordHash === null) {
        res.status(403).json({
          error: `Studio password is not configured on the server yet. Set ${key.toUpperCase()}_PASSWORD in Secrets.`,
        });
        return;
      }
      const expectedHash = envPw ? hashPassword(envPw, account.salt) : account.passwordHash!;
      const candidate = hashPassword(passwordRaw, account.salt);
      const valid = crypto.timingSafeEqual(
        Buffer.from(candidate, 'hex'),
        Buffer.from(expectedHash, 'hex'),
      );
      if (!valid) {
        res.status(401).json({ error: 'Incorrect password. Please try again.' });
        return;
      }
    } else if (account.passwordHash === null) {
      res.status(401).json({
        error: 'This account does not have a password set yet. Use Recover to generate a new password token.',
      });
      return;
    } else {
      const candidate = hashPassword(passwordRaw, account.salt);
      const valid = crypto.timingSafeEqual(
        Buffer.from(candidate, 'hex'),
        Buffer.from(account.passwordHash, 'hex'),
      );
      if (!valid) {
        res.status(401).json({ error: 'Incorrect password. Please try again.' });
        return;
      }
    }

    const accessToken = issueToken(account.username);
    await saveStore();

    res.json({
      accessToken,
      username: account.username,
      player: withClanFields(account.profile),
    });
  });

  app.post('/api/recover', async (req, res) => {
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!emailRaw || !emailRaw.includes('@')) {
      res.status(400).json({ error: 'Please provide a valid registered email address.' });
      return;
    }
    const found = Object.values(store.accounts).find((acc) => acc.email === emailRaw);
    if (found && !STUDIO_GEM_BONUS_ACCOUNTS.has(found.username.toLowerCase())) {
      const recoveryToken = `BW-${crypto.randomBytes(5).toString('hex')}`;
      found.passwordHash = hashPassword(recoveryToken, found.salt);
      await saveStore();
    }
    res.json({
      message: 'If an account matches that email, recovery instructions have been issued.',
    });
  });

  app.get('/api/player', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    res.json({ player: withClanFields(account.profile) });
  });

  app.post('/api/player/sync', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const body = req.body;
    if (typeof body?.gems === 'number' && Number.isFinite(body.gems) && body.gems >= 0) {
      account.profile.gems = Math.floor(body.gems);
    }
    if (body?.inventory && typeof body.inventory === 'object') {
      account.profile.inventory = body.inventory;
    }
    if (body?.wearables && typeof body.wearables === 'object') {
      account.profile.wearables = body.wearables;
    }
    if (Array.isArray(body?.discoveredSplices)) {
      account.profile.discoveredSplices = body.discoveredSplices;
    }
    const nextSkin = sanitizeSkinColor(body?.skinColor);
    if (nextSkin) {
      account.profile.skinColor = nextSkin;
    }
    await saveStore();
    res.json({ player: withClanFields(account.profile) });
  });

  interface LivePlayer {
    id: string;
    username: string;
    clanTag?: string | null;
    skinColor?: string;
    x: number;
    y: number;
    facing: 1 | -1;
    punching?: boolean;
    wearables: {
      hat: string | null;
      wings: string | null;
      tool: string | null;
    };
    lastSeen: number;
  }

  interface ChatEntry {
    id: string;
    sender: string;
    text: string;
    kind: 'chat' | 'system' | 'whisper' | 'emote' | 'sb' | 'clan';
    world?: string;
    target?: string;
    clanTag?: string;
    timestamp: number;
  }

  interface StreamSubscriber {
    clientId: string;
    username: string;
    worldName: string;
    res: express.Response;
  }

  interface WsSubscriber {
    clientId: string;
    username: string;
    worldName: string;
    account: StoredAccount | null;
    ws: WebSocket;
    isAlive: boolean;
  }

  const worldSubscribers = new Map<string, Set<StreamSubscriber>>();
  const worldWsClients = new Map<string, Set<WsSubscriber>>();
  const worldPlayers = new Map<string, Map<string, LivePlayer>>();
  const worldChats = new Map<string, ChatEntry[]>();
  const clanChats = new Map<string, ChatEntry[]>();

  const sendWsPayload = (ws: WebSocket, eventName: string, payload: unknown): boolean => {
    if (ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify({ event: eventName, data: payload }));
      return true;
    } catch {
      return false;
    }
  };

  const hasActiveTransport = (worldName: string, clientId: string): boolean => {
    const sseSubs = worldSubscribers.get(worldName);
    if (sseSubs) {
      for (const s of sseSubs) {
        if (s.clientId === clientId) return true;
      }
    }
    const wsSubs = worldWsClients.get(worldName);
    if (wsSubs) {
      for (const w of wsSubs) {
        if (w.clientId === clientId && w.ws.readyState === WebSocket.OPEN) return true;
      }
    }
    return false;
  };

  const pruneAndGetPlayers = (worldName: string): LivePlayer[] => {
    const map = worldPlayers.get(worldName);
    if (!map) return [];
    const now = Date.now();
    const cutoff = now - 20000;
    for (const [id, p] of map.entries()) {
      if (p.lastSeen < cutoff && !hasActiveTransport(worldName, id)) {
        map.delete(id);
      }
    }
    return Array.from(map.values());
  };

  const broadcastWorldEvent = (
    worldName: string,
    eventName: string,
    payload: unknown,
    excludeClientId?: string,
  ) => {
    const sseSubs = worldSubscribers.get(worldName);
    if (sseSubs && sseSubs.size > 0) {
      const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
      for (const sub of sseSubs) {
        if (excludeClientId && sub.clientId === excludeClientId) continue;
        try {
          sub.res.write(frame);
        } catch {
          sseSubs.delete(sub);
        }
      }
    }
    const wsSubs = worldWsClients.get(worldName);
    if (wsSubs && wsSubs.size > 0) {
      const msg = JSON.stringify({ event: eventName, data: payload });
      for (const sub of wsSubs) {
        if (excludeClientId && sub.clientId === excludeClientId) continue;
        if (sub.ws.readyState !== WebSocket.OPEN) {
          wsSubs.delete(sub);
          continue;
        }
        try {
          sub.ws.send(msg);
        } catch {
          wsSubs.delete(sub);
        }
      }
    }
  };

  const removeClientFromOtherWorlds = (clientId: string, activeWorld: string) => {
    if (!clientId) return;
    for (const [wName, pMap] of worldPlayers.entries()) {
      if (wName === activeWorld) continue;
      if (pMap.delete(clientId)) {
        broadcastWorldEvent(wName, 'players', { players: pruneAndGetPlayers(wName) });
      }
    }
  };

  const broadcastAllWorldsEvent = (eventName: string, payload: unknown) => {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const subs of worldSubscribers.values()) {
      for (const sub of subs) {
        try {
          sub.res.write(frame);
        } catch {
          subs.delete(sub);
        }
      }
    }
    const msg = JSON.stringify({ event: eventName, data: payload });
    for (const wsSubs of worldWsClients.values()) {
      for (const sub of wsSubs) {
        if (sub.ws.readyState !== WebSocket.OPEN) {
          wsSubs.delete(sub);
          continue;
        }
        try {
          sub.ws.send(msg);
        } catch {
          wsSubs.delete(sub);
        }
      }
    }
  };

  const sendDirectEventToUser = (targetLower: string, eventName: string, payload: unknown): string | null => {
    let matchedName: string | null = null;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const subs of worldSubscribers.values()) {
      for (const sub of subs) {
        if (sub.username.toLowerCase() === targetLower) {
          matchedName = sub.username;
          try {
            sub.res.write(frame);
          } catch {
            subs.delete(sub);
          }
        }
      }
    }
    const msg = JSON.stringify({ event: eventName, data: payload });
    for (const wsSubs of worldWsClients.values()) {
      for (const sub of wsSubs) {
        if (sub.username.toLowerCase() === targetLower) {
          matchedName = sub.username;
          if (sub.ws.readyState === WebSocket.OPEN) {
            try {
              sub.ws.send(msg);
            } catch {
              wsSubs.delete(sub);
            }
          }
        }
      }
    }
    return matchedName;
  };

  const pushWorldChat = (worldName: string, entry: ChatEntry) => {
    if (!worldChats.has(worldName)) {
      worldChats.set(worldName, []);
    }
    const list = worldChats.get(worldName)!;
    list.push(entry);
    if (list.length > 40) list.splice(0, list.length - 40);
    broadcastWorldEvent(worldName, 'chat', { message: entry });
  };

  const broadcastClanEvent = (clanId: string, eventName: string, payload: unknown) => {
    const clan = store.clans?.[clanId];
    if (!clan) return;
    const memberSet = new Set(clan.members.map((m) => m.username.toLowerCase()));
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const subs of worldSubscribers.values()) {
      for (const sub of subs) {
        if (!memberSet.has(sub.username.toLowerCase())) continue;
        try {
          sub.res.write(frame);
        } catch {
          subs.delete(sub);
        }
      }
    }
    const msg = JSON.stringify({ event: eventName, data: payload });
    for (const wsSubs of worldWsClients.values()) {
      for (const sub of wsSubs) {
        if (!memberSet.has(sub.username.toLowerCase())) continue;
        if (sub.ws.readyState !== WebSocket.OPEN) {
          wsSubs.delete(sub);
          continue;
        }
        try {
          sub.ws.send(msg);
        } catch {
          wsSubs.delete(sub);
        }
      }
    }
  };

  const pushClanChat = (clanId: string, entry: ChatEntry) => {
    if (!clanChats.has(clanId)) {
      clanChats.set(clanId, []);
    }
    const list = clanChats.get(clanId)!;
    list.push(entry);
    if (list.length > 50) list.splice(0, list.length - 50);
    broadcastClanEvent(clanId, 'clan_chat', { message: entry });
  };

  // ================= CLAN / GUILD ROUTES =================
  app.get('/api/clans', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const clansMap = store.clans || {};
    const list = Object.values(clansMap)
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.tag.toLowerCase().includes(q) ||
          c.leader.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name))
      .map((c) => ({
        id: c.id,
        tag: c.tag,
        name: c.name,
        leader: c.leader,
        memberCount: c.members.length,
        description: c.description,
      }));
    res.json({ clans: list });
  });

  app.get('/api/clans/me', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Log in with an account to join or create a clan.' });
      return;
    }
    const clan = getPlayerClan(account.username);
    res.json({
      clan,
      chatHistory: clan ? (clanChats.get(clan.id) || []).slice(-30) : [],
      player: withClanFields(account.profile),
    });
  });

  app.post('/api/clans/create', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Log in with an online account to create a clan.' });
      return;
    }
    if (getPlayerClan(account.username)) {
      res.status(400).json({ error: 'You are already in a clan. Leave your current clan first.' });
      return;
    }
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ') : '';
    const rawTag = typeof req.body?.tag === 'string' ? req.body.tag.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 120) : '';

    if (!/^[A-Za-z0-9 _-]{3,24}$/.test(rawName)) {
      res.status(400).json({ error: 'Clan name must be 3-24 characters (letters, numbers, spaces, - or _).' });
      return;
    }
    if (!/^[A-Z0-9]{2,5}$/.test(rawTag)) {
      res.status(400).json({ error: 'Clan tag must be 2-5 letters or numbers (e.g. FROST).' });
      return;
    }

    if (!store.clans) store.clans = {};
    const nameLow = rawName.toLowerCase();
    const clash = Object.values(store.clans).find(
      (c) => c.name.toLowerCase() === nameLow || c.tag.toLowerCase() === rawTag.toLowerCase(),
    );
    if (clash) {
      res.status(409).json({
        error:
          clash.tag.toLowerCase() === rawTag.toLowerCase()
            ? `Clan tag [${rawTag}] is already taken.`
            : `Clan name "${rawName}" already exists.`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const id = `clan_${rawTag.toLowerCase()}_${crypto.randomBytes(3).toString('hex')}`;
    const clan: StoredClan = {
      id,
      tag: rawTag,
      name: rawName,
      leader: account.username,
      description: description || `${rawName} guild in Breaworlds 2.`,
      members: [
        {
          username: account.username,
          role: 'leader',
          joinedAt: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.clans[id] = clan;
    await saveStore();

    pushClanChat(id, {
      id: `clansys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      sender: 'Clan',
      clanTag: clan.tag,
      text: `${account.username} founded [${clan.tag}] ${clan.name}!`,
      kind: 'clan',
      timestamp: Date.now(),
    });

    res.status(201).json({
      clan,
      chatHistory: (clanChats.get(id) || []).slice(-30),
      player: withClanFields(account.profile),
    });
  });

  app.post('/api/clans/:id/join', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Log in with an online account to join a clan.' });
      return;
    }
    if (getPlayerClan(account.username)) {
      res.status(400).json({ error: 'You are already in a clan. Leave your current clan first.' });
      return;
    }
    const clan = store.clans?.[req.params.id];
    if (!clan) {
      res.status(404).json({ error: 'Clan not found.' });
      return;
    }
    if (clan.members.length >= 60) {
      res.status(400).json({ error: 'This clan has reached its 60 member cap.' });
      return;
    }
    const nowIso = new Date().toISOString();
    clan.members.push({
      username: account.username,
      role: 'member',
      joinedAt: nowIso,
    });
    clan.updatedAt = nowIso;
    await saveStore();

    broadcastClanEvent(clan.id, 'clan_update', { clan });
    pushClanChat(clan.id, {
      id: `clansys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      sender: 'Clan',
      clanTag: clan.tag,
      text: `${account.username} joined [${clan.tag}] ${clan.name}!`,
      kind: 'clan',
      timestamp: Date.now(),
    });

    res.json({
      clan,
      chatHistory: (clanChats.get(clan.id) || []).slice(-30),
      player: withClanFields(account.profile),
    });
  });

  app.post('/api/clans/leave', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const clan = getPlayerClan(account.username);
    if (!clan) {
      res.status(404).json({ error: 'You are not in a clan.' });
      return;
    }
    const lower = account.username.toLowerCase();
    clan.members = clan.members.filter((m) => m.username.toLowerCase() !== lower);
    if (clan.members.length === 0) {
      delete store.clans![clan.id];
      clanChats.delete(clan.id);
      for (const w of Object.values(store.worlds)) {
        if (Array.isArray(w.worldClanAccess)) {
          w.worldClanAccess = w.worldClanAccess.filter((cid) => cid !== clan.id);
        }
        for (const sl of w.smallLocks) {
          if (Array.isArray(sl.clanAccess)) {
            sl.clanAccess = sl.clanAccess.filter((cid) => cid !== clan.id);
          }
        }
      }
      await saveStore();
      res.json({ clan: null, disbanded: true, player: withClanFields(account.profile) });
      return;
    }

    if (clan.leader.toLowerCase() === lower) {
      const nextLeader =
        clan.members.find((m) => m.role === 'officer') || clan.members[0];
      nextLeader.role = 'leader';
      clan.leader = nextLeader.username;
    }
    clan.updatedAt = new Date().toISOString();
    await saveStore();

    broadcastClanEvent(clan.id, 'clan_update', { clan });
    pushClanChat(clan.id, {
      id: `clansys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      sender: 'Clan',
      clanTag: clan.tag,
      text: `${account.username} left the clan.`,
      kind: 'clan',
      timestamp: Date.now(),
    });

    res.json({ clan: null, player: withClanFields(account.profile) });
  });

  app.post('/api/clans/manage', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const clan = getPlayerClan(account.username);
    if (!clan) {
      res.status(404).json({ error: 'You are not in a clan.' });
      return;
    }
    const actor = clan.members.find((m) => m.username.toLowerCase() === account.username.toLowerCase());
    if (!actor || (actor.role !== 'leader' && actor.role !== 'officer')) {
      res.status(403).json({ error: 'Only the Clan Leader or Officers can manage the clan.' });
      return;
    }

    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    const targetName = typeof req.body?.target === 'string' ? req.body.target.trim() : '';

    if (action === 'update_desc') {
      const desc = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 120) : '';
      clan.description = desc || `${clan.name} guild in Breaworlds 2.`;
      clan.updatedAt = new Date().toISOString();
      await saveStore();
      broadcastClanEvent(clan.id, 'clan_update', { clan });
      res.json({ clan });
      return;
    }

    const targetMember = clan.members.find((m) => m.username.toLowerCase() === targetName.toLowerCase());
    if (!targetMember) {
      res.status(404).json({ error: 'Member not found in your clan.' });
      return;
    }
    if (targetMember.username.toLowerCase() === account.username.toLowerCase()) {
      res.status(400).json({ error: 'Use Leave Clan instead.' });
      return;
    }

    if (action === 'promote' || action === 'demote') {
      if (actor.role !== 'leader') {
        res.status(403).json({ error: 'Only the Clan Leader can promote or demote members.' });
        return;
      }
      targetMember.role = action === 'promote' ? 'officer' : 'member';
      clan.updatedAt = new Date().toISOString();
      await saveStore();
      broadcastClanEvent(clan.id, 'clan_update', { clan });
      pushClanChat(clan.id, {
        id: `clansys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        sender: 'Clan',
        clanTag: clan.tag,
        text: `${account.username} ${action === 'promote' ? 'promoted' : 'demoted'} ${targetMember.username} to ${targetMember.role}.`,
        kind: 'clan',
        timestamp: Date.now(),
      });
      res.json({ clan });
      return;
    }

    if (action === 'kick') {
      if (targetMember.role === 'leader' || (actor.role === 'officer' && targetMember.role === 'officer')) {
        res.status(403).json({ error: 'You cannot remove a member of equal or higher rank.' });
        return;
      }
      clan.members = clan.members.filter((m) => m.username.toLowerCase() !== targetMember.username.toLowerCase());
      clan.updatedAt = new Date().toISOString();
      await saveStore();

      // Notify kicked member directly if online (SSE + WebSocket)
      sendDirectEventToUser(targetMember.username.toLowerCase(), 'clan_update', {
        clan: null,
        kickedBy: account.username,
      });
      broadcastClanEvent(clan.id, 'clan_update', { clan });
      pushClanChat(clan.id, {
        id: `clansys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        sender: 'Clan',
        clanTag: clan.tag,
        text: `${account.username} removed ${targetMember.username} from the clan.`,
        kind: 'clan',
        timestamp: Date.now(),
      });
      res.json({ clan });
      return;
    }

    res.status(400).json({ error: 'Unknown clan management action.' });
  });

  app.post('/api/clans/chat', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Log in with an online account to use clan chat.' });
      return;
    }
    const clan = getPlayerClan(account.username);
    if (!clan) {
      res.status(404).json({ error: 'Join or create a clan first to use clan chat.' });
      return;
    }
    const userKey = account.username.toLowerCase();
    if (store.bannedUsers?.[userKey]) {
      res.status(403).json({ error: 'You are banned from Breaworlds 2.' });
      return;
    }
    const mute = store.mutedUsers?.[userKey];
    if (mute && mute.until > Date.now() && !STUDIO_GEM_BONUS_ACCOUNTS.has(userKey)) {
      const minsLeft = Math.max(1, Math.ceil((mute.until - Date.now()) / 60000));
      res.status(403).json({ error: `You are muted by ${mute.mutedBy} (${minsLeft}m left).` });
      return;
    }

    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 220) : '';
    const worldName =
      typeof req.body?.world === 'string'
        ? req.body.world.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18)
        : undefined;
    if (!text) {
      res.status(400).json({ error: 'Empty clan message.' });
      return;
    }
    const entry: ChatEntry = {
      id: `clanmsg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      sender: account.username,
      text,
      kind: 'clan',
      world: worldName,
      clanTag: clan.tag,
      timestamp: Date.now(),
    };
    pushClanChat(clan.id, entry);
    res.json({ ok: true, message: entry });
  });

  app.get('/api/worlds', (_req, res) => {
    const list = Object.values(store.worlds).map((w) => ({
      name: w.name,
      theme: w.theme,
      owner: w.invisibleLock ? null : w.owner,
      locked: w.invisibleLock ? false : Boolean(w.worldLockPos),
      onlineCount: pruneAndGetPlayers(w.name).length,
      updatedAt: w.updatedAt,
    }));
    res.json({ worlds: list });
  });

  app.get('/api/staff', (_req, res) => {
    const staffMap = new Map<string, { username: string; world: string }>();
    const allWorldNames = new Set<string>([
      ...worldPlayers.keys(),
      ...worldSubscribers.keys(),
      ...worldWsClients.keys(),
    ]);
    for (const wName of allWorldNames) {
      for (const p of pruneAndGetPlayers(wName)) {
        const key = p.username.toLowerCase();
        if (STUDIO_GEM_BONUS_ACCOUNTS.has(key) && !staffMap.has(key)) {
          staffMap.set(key, { username: p.username, world: wName });
        }
      }
      const subs = worldSubscribers.get(wName);
      if (subs) {
        for (const sub of subs) {
          const key = sub.username.toLowerCase();
          if (STUDIO_GEM_BONUS_ACCOUNTS.has(key) && !staffMap.has(key)) {
            staffMap.set(key, { username: sub.username, world: wName });
          }
        }
      }
      const wsSubs = worldWsClients.get(wName);
      if (wsSubs) {
        for (const sub of wsSubs) {
          if (sub.ws.readyState !== WebSocket.OPEN) continue;
          const key = sub.username.toLowerCase();
          if (STUDIO_GEM_BONUS_ACCOUNTS.has(key) && !staffMap.has(key)) {
            staffMap.set(key, { username: sub.username, world: wName });
          }
        }
      }
    }
    const staff = Array.from(staffMap.values());
    res.json({ count: staff.length, staff });
  });

  app.get('/api/worlds/:name', async (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    if (!store.worlds[clean]) {
      store.worlds[clean] = createInitialWorld(clean);
      await saveStore();
    }
    res.json({
      world: store.worlds[clean],
      players: pruneAndGetPlayers(clean),
    });
  });

  app.get('/api/worlds/:name/stream', (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const clientId = typeof req.query.clientId === 'string' ? req.query.clientId.slice(0, 64) : '';
    const username = typeof req.query.username === 'string' ? req.query.username.slice(0, 24) : 'Player';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(':connected\n\n');

    if (clientId) {
      removeClientFromOtherWorlds(clientId, clean);
    }

    if (!worldSubscribers.has(clean)) {
      worldSubscribers.set(clean, new Set());
    }
    const sub: StreamSubscriber = { clientId, username, worldName: clean, res };
    const ban = store.bannedUsers?.[username.toLowerCase()];
    if (ban) {
      res.write(
        `event: force_kick\ndata: ${JSON.stringify({
          kind: 'ban',
          by: ban.bannedBy,
          reason: ban.reason,
        })}\n\n`,
      );
      res.end();
      return;
    }
    worldSubscribers.get(clean)!.add(sub);

    res.write(`event: players\ndata: ${JSON.stringify({ players: pruneAndGetPlayers(clean) })}\n\n`);
    const history = worldChats.get(clean) || [];
    if (history.length > 0) {
      res.write(`event: chat_history\ndata: ${JSON.stringify({ messages: history.slice(-20) })}\n\n`);
    }
    const subClan = getPlayerClan(username);
    if (subClan) {
      const clanHistory = clanChats.get(subClan.id) || [];
      if (clanHistory.length > 0) {
        res.write(`event: clan_chat_history\ndata: ${JSON.stringify({ messages: clanHistory.slice(-25) })}\n\n`);
      }
    }

    const keepAlive = setInterval(() => {
      try {
        res.write(':ping\n\n');
        const pEntry = clientId ? worldPlayers.get(clean)?.get(clientId) : undefined;
        if (pEntry) pEntry.lastSeen = Date.now();
      } catch {
        clearInterval(keepAlive);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      worldSubscribers.get(clean)?.delete(sub);
      if (clientId && !hasActiveTransport(clean, clientId) && worldPlayers.get(clean)?.delete(clientId)) {
        broadcastWorldEvent(clean, 'players', { players: pruneAndGetPlayers(clean) });
      }
    });
  });

  app.post('/api/worlds/:name/presence', (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : '';
    const authAcc = getAuthAccount(req);
    const username =
      authAcc?.username ||
      (typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 24) : 'Player') ||
      'Player';
    const x = typeof req.body?.x === 'number' && Number.isFinite(req.body.x) ? req.body.x : 0;
    const y = typeof req.body?.y === 'number' && Number.isFinite(req.body.y) ? req.body.y : 0;
    const facing: 1 | -1 = req.body?.facing === -1 ? -1 : 1;
    const punching = Boolean(req.body?.punching);
    const wearables =
      req.body?.wearables && typeof req.body.wearables === 'object'
        ? {
            hat: typeof req.body.wearables.hat === 'string' ? req.body.wearables.hat : null,
            wings: typeof req.body.wearables.wings === 'string' ? req.body.wearables.wings : null,
            tool: typeof req.body.wearables.tool === 'string' ? req.body.wearables.tool : null,
          }
        : { hat: null, wings: null, tool: null };

    if (!clientId) {
      res.status(400).json({ error: 'Missing clientId' });
      return;
    }
    if (store.bannedUsers?.[username.toLowerCase()]) {
      res.status(403).json({ error: 'Banned' });
      return;
    }

    removeClientFromOtherWorlds(clientId, clean);

    if (!worldPlayers.has(clean)) {
      worldPlayers.set(clean, new Map());
    }
    const pMap = worldPlayers.get(clean)!;
    const wasNew = !pMap.has(clientId);
    const liveClan = getPlayerClan(username);
    const presenceSkin =
      sanitizeSkinColor(req.body?.skinColor) || store.accounts[username.toLowerCase()]?.profile?.skinColor;
    const liveEntry: LivePlayer = {
      id: clientId,
      username,
      clanTag: liveClan ? liveClan.tag : null,
      ...(presenceSkin ? { skinColor: presenceSkin } : {}),
      x,
      y,
      facing,
      punching,
      wearables,
      lastSeen: Date.now(),
    };
    pMap.set(clientId, liveEntry);

    if (wasNew) {
      broadcastWorldEvent(clean, 'players', { players: pruneAndGetPlayers(clean) }, clientId);
    } else {
      broadcastWorldEvent(clean, 'player_state', { player: liveEntry }, clientId);
    }
    res.json({ ok: true, players: pruneAndGetPlayers(clean) });
  });

  app.post('/api/worlds/:name/chat', (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : '';
    const authAcc = getAuthAccount(req);
    const username = authAcc?.username || (typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 24) : 'Player');
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 220) : '';
    const kind = req.body?.kind === 'emote' || req.body?.kind === 'whisper' || req.body?.kind === 'sb'
      ? req.body.kind
      : 'chat';
    const targetName = typeof req.body?.target === 'string' ? req.body.target.trim().slice(0, 24) : '';

    if (!text) {
      res.status(400).json({ error: 'Empty message' });
      return;
    }
    const userKey = username.toLowerCase();
    if (store.bannedUsers?.[userKey]) {
      res.status(403).json({ error: 'You are banned from Breaworlds 2.' });
      return;
    }
    const mute = store.mutedUsers?.[userKey];
    if (mute && mute.until > Date.now() && !STUDIO_GEM_BONUS_ACCOUNTS.has(userKey)) {
      const minsLeft = Math.max(1, Math.ceil((mute.until - Date.now()) / 60000));
      res.status(403).json({ error: `You are muted by ${mute.mutedBy} (${minsLeft}m left).` });
      return;
    }
    if (mute && mute.until <= Date.now() && store.mutedUsers) {
      delete store.mutedUsers[userKey];
    }

    const now = Date.now();
    const id = `msg_${now}_${crypto.randomBytes(4).toString('hex')}`;

    if (kind === 'whisper' && targetName) {
      const targetLower = targetName.toLowerCase();
      let resolvedTarget: string | null = null;
      for (const subs of worldSubscribers.values()) {
        for (const sub of subs) {
          if (sub.username.toLowerCase() === targetLower) {
            resolvedTarget = sub.username;
            break;
          }
        }
        if (resolvedTarget) break;
      }
      if (!resolvedTarget) {
        for (const wsSubs of worldWsClients.values()) {
          for (const sub of wsSubs) {
            if (sub.ws.readyState === WebSocket.OPEN && sub.username.toLowerCase() === targetLower) {
              resolvedTarget = sub.username;
              break;
            }
          }
          if (resolvedTarget) break;
        }
      }
      if (!resolvedTarget) {
        res.status(404).json({ error: `Player "${targetName}" is not online right now.` });
        return;
      }
      const entry: ChatEntry = {
        id,
        sender: username,
        target: resolvedTarget,
        text,
        kind: 'whisper',
        world: clean,
        timestamp: now,
      };
      sendDirectEventToUser(targetLower, 'whisper', { message: entry });
      if (username.toLowerCase() !== targetLower) {
        sendDirectEventToUser(username.toLowerCase(), 'whisper', { message: entry });
      }
      res.json({ ok: true, message: entry });
      return;
    }

    if (kind === 'sb') {
      const entry: ChatEntry = {
        id,
        sender: username,
        text,
        kind: 'sb',
        world: clean,
        timestamp: now,
      };
      broadcastAllWorldsEvent('super_broadcast', { message: entry });
      res.json({ ok: true, message: entry });
      return;
    }

    const entry: ChatEntry = {
      id,
      sender: username,
      text,
      kind,
      world: clean,
      timestamp: now,
    };
    pushWorldChat(clean, entry);
    res.json({ ok: true, message: entry });
  });

  app.post('/api/worlds/:name/drop', async (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const existing = store.worlds[clean] || createInitialWorld(clean);
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim().slice(0, 40) : '';
    const countRaw = Number(req.body?.count);
    const count = Number.isFinite(countRaw) ? Math.min(999, Math.max(1, Math.floor(countRaw))) : 1;
    const x = typeof req.body?.x === 'number' && Number.isFinite(req.body.x) ? req.body.x : existing.spawnX * 36;
    const y = typeof req.body?.y === 'number' && Number.isFinite(req.body.y) ? req.body.y : existing.spawnY * 36;
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 24) : 'Player';

    if (!itemId || itemId === 'fist' || itemId === 'wrench') {
      res.status(400).json({ error: 'Cannot drop this tool.' });
      return;
    }

    if (!Array.isArray(existing.droppedItems)) {
      existing.droppedItems = [];
    }

    const drop: WorldDropItem = {
      id: `drop_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      itemId,
      count,
      x: Math.max(16, Math.min(WORLD_WIDTH * 36 - 16, x)),
      y: Math.max(16, Math.min(WORLD_HEIGHT * 36 - 16, y)),
      droppedBy: username,
      droppedAt: Date.now(),
    };

    existing.droppedItems.push(drop);
    if (existing.droppedItems.length > 60) {
      existing.droppedItems.splice(0, existing.droppedItems.length - 60);
    }
    existing.updatedAt = new Date().toISOString();
    store.worlds[clean] = existing;
    await saveStore();
    broadcastWorldEvent(clean, 'drops_update', { droppedItems: existing.droppedItems });
    res.json({ ok: true, drop, droppedItems: existing.droppedItems });
  });

  app.post('/api/worlds/:name/pickup', async (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const existing = store.worlds[clean];
    const dropId = typeof req.body?.dropId === 'string' ? req.body.dropId : '';
    if (!existing || !Array.isArray(existing.droppedItems) || !dropId) {
      res.status(404).json({ error: 'Drop no longer exists' });
      return;
    }

    const idx = existing.droppedItems.findIndex((d) => d.id === dropId);
    if (idx < 0) {
      res.status(404).json({ error: 'Already picked up' });
      return;
    }

    const [picked] = existing.droppedItems.splice(idx, 1);
    existing.updatedAt = new Date().toISOString();
    store.worlds[clean] = existing;
    await saveStore();
    broadcastWorldEvent(clean, 'drops_update', { droppedItems: existing.droppedItems });
    res.json({ ok: true, picked, droppedItems: existing.droppedItems });
  });

  app.post('/api/mod/find', async (req, res) => {
    const account = getAuthAccount(req);
    if (!isModAccount(account) || !account) {
      res.status(403).json({ error: 'Only Studio Mods (Mailbox / Bitdawn) can use /find.' });
      return;
    }
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim().slice(0, 48) : '';
    const rawCount = Number(req.body?.count);
    const count = Number.isFinite(rawCount) ? Math.min(200, Math.max(1, Math.floor(rawCount))) : 1;
    if (!itemId || itemId === 'fist' || itemId === 'wrench') {
      res.status(400).json({ error: 'Invalid item id.' });
      return;
    }
    account.profile.inventory[itemId] = (account.profile.inventory[itemId] || 0) + count;
    await saveStore();
    res.json({ ok: true, itemId, count, player: account.profile });
  });

  app.post('/api/mod/command', async (req, res) => {
    const account = getAuthAccount(req);
    if (!isModAccount(account) || !account) {
      res.status(403).json({ error: 'Only Studio Mods (Mailbox / Bitdawn) can use mod commands.' });
      return;
    }
    const command = typeof req.body?.command === 'string' ? req.body.command.toLowerCase() : '';
    const targetRaw = typeof req.body?.target === 'string' ? req.body.target.trim().slice(0, 24) : '';
    const worldRaw = typeof req.body?.worldName === 'string' ? req.body.worldName : 'START';
    const worldClean = worldRaw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 120)
        : 'Moderated by Studio Staff';
    const minutesRaw = Number(req.body?.minutes);
    const minutes = Number.isFinite(minutesRaw) ? Math.min(1440, Math.max(1, Math.floor(minutesRaw))) : 10;

    if (!targetRaw) {
      res.status(400).json({ error: 'Specify a target player name.' });
      return;
    }
    const targetKey = targetRaw.toLowerCase();
    if (STUDIO_GEM_BONUS_ACCOUNTS.has(targetKey)) {
      res.status(400).json({ error: 'Cannot moderate another Studio Founder.' });
      return;
    }

    const displayTarget = store.accounts[targetKey]?.username || targetRaw;
    if (!store.bannedUsers) store.bannedUsers = {};
    if (!store.mutedUsers) store.mutedUsers = {};

    if (command === 'ban') {
      store.bannedUsers[targetKey] = {
        username: displayTarget,
        reason,
        bannedBy: account.username,
        bannedAt: Date.now(),
      };
      for (const [tok, userKey] of Object.entries(store.sessions)) {
        if (userKey === targetKey) delete store.sessions[tok];
      }
      sendDirectEventToUser(targetKey, 'force_kick', {
        kind: 'ban',
        by: account.username,
        reason,
      });
      for (const [wName, subs] of worldSubscribers.entries()) {
        for (const sub of subs) {
          if (sub.username.toLowerCase() === targetKey) subs.delete(sub);
        }
        const wsSubs = worldWsClients.get(wName);
        if (wsSubs) {
          for (const sub of wsSubs) {
            if (sub.username.toLowerCase() === targetKey) {
              wsSubs.delete(sub);
              try {
                sub.ws.close();
              } catch {
                // ignore
              }
            }
          }
        }
        const pMap = worldPlayers.get(wName);
        if (pMap) {
          let removed = false;
          for (const [cid, lp] of pMap.entries()) {
            if (lp.username.toLowerCase() === targetKey) {
              pMap.delete(cid);
              removed = true;
            }
          }
          if (removed) {
            broadcastWorldEvent(wName, 'players', { players: pruneAndGetPlayers(wName) });
          }
        }
      }
      await saveStore();
      pushWorldChat(worldClean, {
        id: `mod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        sender: 'System',
        text: `${account.username} banned ${displayTarget} (${reason}).`,
        kind: 'system',
        timestamp: Date.now(),
      });
      res.json({ ok: true, message: `Banned ${displayTarget}.` });
      return;
    }

    if (command === 'unban') {
      if (!store.bannedUsers[targetKey]) {
        res.status(404).json({ error: `${displayTarget} is not banned.` });
        return;
      }
      delete store.bannedUsers[targetKey];
      await saveStore();
      res.json({ ok: true, message: `Unbanned ${displayTarget}.` });
      return;
    }

    if (command === 'mute') {
      store.mutedUsers[targetKey] = {
        username: displayTarget,
        until: Date.now() + minutes * 60000,
        mutedBy: account.username,
      };
      await saveStore();
      pushWorldChat(worldClean, {
        id: `mod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        sender: 'System',
        text: `${account.username} muted ${displayTarget} for ${minutes}m.`,
        kind: 'system',
        timestamp: Date.now(),
      });
      res.json({ ok: true, message: `Muted ${displayTarget} for ${minutes}m.` });
      return;
    }

    if (command === 'unmute') {
      delete store.mutedUsers[targetKey];
      await saveStore();
      res.json({ ok: true, message: `Unmuted ${displayTarget}.` });
      return;
    }

    if (command === 'kill') {
      const hitName = sendDirectEventToUser(targetKey, 'force_kill', {
        by: account.username,
      });
      if (!hitName) {
        res.status(404).json({ error: `${displayTarget} is not online right now.` });
        return;
      }
      pushWorldChat(worldClean, {
        id: `mod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        sender: 'System',
        text: `${account.username} zapped ${displayTarget} back to the White Door!`,
        kind: 'system',
        timestamp: Date.now(),
      });
      res.json({ ok: true, message: `Zapped ${displayTarget}!` });
      return;
    }

    res.status(400).json({ error: 'Unknown mod command.' });
  });

  app.post('/api/worlds/:name/kick', (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const authAcc = getAuthAccount(req);
    const kicker =
      authAcc?.username ||
      (typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 24) : 'GuestBuilder');
    const targetRaw = typeof req.body?.target === 'string' ? req.body.target.trim().slice(0, 24) : '';

    if (!targetRaw) {
      res.status(400).json({ error: 'Usage: /kick <username>' });
      return;
    }
    const targetLower = targetRaw.toLowerCase();
    if (targetLower === kicker.toLowerCase()) {
      res.status(400).json({ error: 'You cannot kick yourself.' });
      return;
    }
    if (STUDIO_GEM_BONUS_ACCOUNTS.has(targetLower)) {
      res.status(403).json({ error: 'You cannot kick a Studio Founder.' });
      return;
    }
    const w = store.worlds[clean];
    const lowerKicker = kicker.toLowerCase();
    const isWorldManager =
      isModAccount(authAcc) ||
      (Boolean(w?.owner) &&
        (w!.owner!.toLowerCase() === lowerKicker ||
          (w!.worldAccess || []).some((u) => u.toLowerCase() === lowerKicker) ||
          hasWorldClanAccess(w, kicker)));
    if (!isWorldManager) {
      res.status(403).json({
        error: w?.owner
          ? `Only ${w.owner}, trusted builders, or Studio Staff can kick players here.`
          : 'Lock this world with a World Lock before kicking visitors.',
      });
      return;
    }
    if (w?.owner && w.owner.toLowerCase() === targetLower && !isModAccount(authAcc)) {
      res.status(403).json({ error: 'You cannot kick the world owner out of their own world.' });
      return;
    }

    let kickedName = targetRaw;
    let found = false;
    const subs = worldSubscribers.get(clean);
    if (subs) {
      for (const sub of subs) {
        if (sub.username.toLowerCase() === targetLower) {
          kickedName = sub.username;
          found = true;
          try {
            sub.res.write(
              `event: force_kick\ndata: ${JSON.stringify({
                kind: 'kick',
                by: kicker,
                world: clean,
              })}\n\n`,
            );
          } catch {
            // ignore
          }
          subs.delete(sub);
        }
      }
    }
    const wsSubs = worldWsClients.get(clean);
    if (wsSubs) {
      for (const sub of wsSubs) {
        if (sub.username.toLowerCase() === targetLower) {
          kickedName = sub.username;
          found = true;
          sendWsPayload(sub.ws, 'force_kick', {
            kind: 'kick',
            by: kicker,
            world: clean,
          });
          wsSubs.delete(sub);
        }
      }
    }
    const pMap = worldPlayers.get(clean);
    if (pMap) {
      for (const [cid, lp] of pMap.entries()) {
        if (lp.username.toLowerCase() === targetLower) {
          kickedName = lp.username;
          found = true;
          pMap.delete(cid);
        }
      }
    }
    if (!found) {
      res.status(404).json({ error: `Player "${targetRaw}" is not in ${clean}.` });
      return;
    }

    broadcastWorldEvent(clean, 'players', { players: pruneAndGetPlayers(clean) });
    pushWorldChat(clean, {
      id: `kick_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      sender: 'System',
      text: `${kicker} kicked ${kickedName} out of ${clean}!`,
      kind: 'system',
      timestamp: Date.now(),
    });
    res.json({ ok: true, message: `Kicked ${kickedName} from ${clean}.` });
  });

  app.post('/api/worlds/:name/vending/configure', async (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const existing = store.worlds[clean];
    if (!existing) {
      res.status(404).json({ error: 'World not found' });
      return;
    }
    const authAcc = getAuthAccount(req);
    const username =
      authAcc?.username ||
      (typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 24) : 'Player');
    const tx = Number(req.body?.tx);
    const ty = Number(req.body?.ty);
    if (!Number.isInteger(tx) || !Number.isInteger(ty) || tx < 0 || ty < 0 || tx >= WORLD_WIDTH || ty >= WORLD_HEIGHT) {
      res.status(400).json({ error: 'Invalid vending coordinates' });
      return;
    }
    const tileId = existing.tiles[ty * WORLD_WIDTH + tx];
    if (tileId !== 'vending_machine' && tileId !== 'vending_lock') {
      res.status(400).json({ error: 'No vending tile at this location.' });
      return;
    }
    if (!existing.vendingMachines) existing.vendingMachines = {};
    const key = `${tx},${ty}`;
    const cur: VendingMachineData = existing.vendingMachines[key] || {
      owner: existing.smallLocks.find((l) => l.x === tx && l.y === ty)?.owner || existing.owner || username,
      itemId: null,
      stock: 0,
      currency: 'world_lock',
      priceLocks: 1,
      earnedWorldLocks: 0,
      earnedTitaniumLocks: 0,
    };
    if (cur.owner.toLowerCase() !== username.toLowerCase() && !isModAccount(authAcc)) {
      res.status(403).json({ error: `Only ${cur.owner} can configure this vending machine.` });
      return;
    }

    const action = typeof req.body?.action === 'string' ? req.body.action : 'stock';
    if (action === 'collect') {
      const earnedWL = Math.max(0, Math.floor(cur.earnedWorldLocks || 0));
      const earnedTL = Math.max(0, Math.floor(cur.earnedTitaniumLocks || 0));
      if (earnedWL <= 0 && earnedTL <= 0) {
        res.status(400).json({ error: 'No earned World Locks or Titanium Locks to collect.' });
        return;
      }
      cur.earnedWorldLocks = 0;
      cur.earnedTitaniumLocks = 0;
      if (authAcc) {
        if (earnedWL > 0) {
          authAcc.profile.inventory.world_lock = (authAcc.profile.inventory.world_lock || 0) + earnedWL;
        }
        if (earnedTL > 0) {
          authAcc.profile.inventory.titanium_lock = (authAcc.profile.inventory.titanium_lock || 0) + earnedTL;
        }
      }
      existing.vendingMachines[key] = cur;
      existing.updatedAt = new Date().toISOString();
      await saveStore();
      broadcastWorldEvent(clean, 'world_update', { world: existing });
      res.json({
        ok: true,
        world: existing,
        collectedWorldLocks: earnedWL,
        collectedTitaniumLocks: earnedTL,
        player: authAcc?.profile,
      });
      return;
    }

    if (action === 'withdraw') {
      const earnedWL = Math.max(0, Math.floor(cur.earnedWorldLocks || 0));
      const earnedTL = Math.max(0, Math.floor(cur.earnedTitaniumLocks || 0));
      if ((!cur.itemId || cur.stock <= 0) && earnedWL <= 0 && earnedTL <= 0) {
        res.status(400).json({ error: 'Nothing in stock or earned locks to withdraw.' });
        return;
      }
      const returnedItemId = cur.itemId;
      const returnedCount = Math.max(0, Math.floor(cur.stock || 0));
      cur.stock = 0;
      cur.itemId = null;
      cur.earnedWorldLocks = 0;
      cur.earnedTitaniumLocks = 0;
      if (authAcc) {
        if (returnedItemId && returnedCount > 0) {
          authAcc.profile.inventory[returnedItemId] =
            (authAcc.profile.inventory[returnedItemId] || 0) + returnedCount;
        }
        if (earnedWL > 0) {
          authAcc.profile.inventory.world_lock = (authAcc.profile.inventory.world_lock || 0) + earnedWL;
        }
        if (earnedTL > 0) {
          authAcc.profile.inventory.titanium_lock = (authAcc.profile.inventory.titanium_lock || 0) + earnedTL;
        }
      }
      existing.vendingMachines[key] = cur;
      existing.updatedAt = new Date().toISOString();
      await saveStore();
      broadcastWorldEvent(clean, 'world_update', { world: existing });
      res.json({
        ok: true,
        world: existing,
        returnedItemId,
        returnedCount,
        collectedWorldLocks: earnedWL,
        collectedTitaniumLocks: earnedTL,
        player: authAcc?.profile,
      });
      return;
    }

    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim().slice(0, 48) : cur.itemId;
    const addStockRaw = Number(req.body?.addStock);
    const addStock = Number.isFinite(addStockRaw) ? Math.max(0, Math.floor(addStockRaw)) : 0;
    const currency: 'world_lock' | 'titanium_lock' =
      req.body?.currency === 'titanium_lock' ? 'titanium_lock' : 'world_lock';
    const priceRaw = Number(req.body?.priceLocks ?? req.body?.priceGems);
    const priceLocks = Number.isFinite(priceRaw)
      ? Math.min(999, Math.max(1, Math.floor(priceRaw)))
      : Math.max(1, Math.floor(cur.priceLocks ?? 1));

    if (!itemId || itemId === 'fist' || itemId === 'wrench') {
      res.status(400).json({ error: 'Select a valid item to sell.' });
      return;
    }
    if (cur.itemId && cur.stock > 0 && cur.itemId !== itemId) {
      res.status(400).json({ error: 'Withdraw current stock before switching to a different item.' });
      return;
    }
    const nextStock = (cur.itemId === itemId ? cur.stock : 0) + addStock;
    if (nextStock <= 0) {
      res.status(400).json({ error: 'Stock at least 1 item to list it in the vending machine.' });
      return;
    }
    if (authAcc && addStock > 0) {
      const owned = authAcc.profile.inventory[itemId] || 0;
      if (owned < addStock) {
        res.status(400).json({ error: 'You do not have enough of that item.' });
        return;
      }
      const nextCount = owned - addStock;
      authAcc.profile.inventory[itemId] = nextCount;
      if (nextCount <= 0) {
        const w = authAcc.profile.wearables;
        if (w.hat === itemId) w.hat = null;
        if (w.wings === itemId) w.wings = null;
        if (w.tool === itemId) w.tool = null;
      }
    }

    existing.vendingMachines[key] = {
      owner: cur.owner,
      itemId,
      stock: nextStock,
      currency,
      priceLocks,
      earnedWorldLocks: cur.earnedWorldLocks || 0,
      earnedTitaniumLocks: cur.earnedTitaniumLocks || 0,
    };
    existing.updatedAt = new Date().toISOString();
    await saveStore();
    broadcastWorldEvent(clean, 'world_update', { world: existing });
    res.json({ ok: true, world: existing, player: authAcc?.profile });
  });

  app.post('/api/worlds/:name/vending/buy', async (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const existing = store.worlds[clean];
    if (!existing) {
      res.status(404).json({ error: 'World not found' });
      return;
    }
    const authAcc = getAuthAccount(req);
    const buyerName =
      authAcc?.username ||
      (typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 24) : 'GuestBuilder');
    const tx = Number(req.body?.tx);
    const ty = Number(req.body?.ty);
    const qtyRaw = Number(req.body?.qty);
    const qty = Number.isFinite(qtyRaw) ? Math.min(99, Math.max(1, Math.floor(qtyRaw))) : 1;
    const key = `${tx},${ty}`;
    const vend = existing.vendingMachines?.[key];

    if (!vend || !vend.itemId || vend.stock < qty) {
      res.status(400).json({ error: 'Not enough stock in this vending machine.' });
      return;
    }
    const currency: 'world_lock' | 'titanium_lock' =
      vend.currency === 'titanium_lock' ? 'titanium_lock' : 'world_lock';
    const lockLabel = currency === 'titanium_lock' ? 'Titanium Lock' : 'World Lock';
    const unitPrice = Math.max(1, Math.floor(vend.priceLocks ?? 1));
    const totalCost = unitPrice * qty;

    if (authAcc) {
      const buyerLocks = authAcc.profile.inventory[currency] || 0;
      if (buyerLocks < totalCost) {
        res.status(400).json({
          error: `Need ${totalCost} ${lockLabel}${totalCost === 1 ? '' : 's'}!`,
        });
        return;
      }
      authAcc.profile.inventory[currency] = buyerLocks - totalCost;
      authAcc.profile.inventory[vend.itemId] = (authAcc.profile.inventory[vend.itemId] || 0) + qty;
    }

    if (vend.owner.toLowerCase() !== buyerName.toLowerCase()) {
      if (currency === 'titanium_lock') {
        vend.earnedTitaniumLocks = (vend.earnedTitaniumLocks || 0) + totalCost;
      } else {
        vend.earnedWorldLocks = (vend.earnedWorldLocks || 0) + totalCost;
      }
    } else if (authAcc) {
      // Owner buying from own machine keeps their locks intact
      authAcc.profile.inventory[currency] = (authAcc.profile.inventory[currency] || 0) + totalCost;
    }

    vend.stock -= qty;
    existing.updatedAt = new Date().toISOString();
    await saveStore();
    broadcastWorldEvent(clean, 'world_update', { world: existing });
    res.json({
      ok: true,
      world: existing,
      itemId: vend.itemId,
      qty,
      currency,
      totalCost,
      player: authAcc?.profile,
    });
  });

  app.post('/api/worlds/:name/sign', async (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const existing = store.worlds[clean];
    if (!existing) {
      res.status(404).json({ error: 'World not found' });
      return;
    }
    const authAcc = getAuthAccount(req);
    const username =
      authAcc?.username ||
      (typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 24) : '');
    const lowerUser = username.toLowerCase();
    const hasAccess =
      !existing.owner ||
      isModAccount(authAcc) ||
      existing.owner.toLowerCase() === lowerUser ||
      (existing.worldAccess || []).some((u) => u.toLowerCase() === lowerUser) ||
      hasWorldClanAccess(existing, username);
    if (!hasAccess) {
      res.status(403).json({ error: `Only ${existing.owner} or trusted builders can edit signs here.` });
      return;
    }
    const tx = Number(req.body?.tx);
    const ty = Number(req.body?.ty);
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 120) : '';
    if (!Number.isInteger(tx) || !Number.isInteger(ty) || existing.tiles[ty * WORLD_WIDTH + tx] !== 'sign_block') {
      res.status(400).json({ error: 'No sign here' });
      return;
    }
    if (!existing.signs) existing.signs = {};
    existing.signs[`${tx},${ty}`] = text;
    existing.updatedAt = new Date().toISOString();
    await saveStore();
    broadcastWorldEvent(clean, 'world_update', { world: existing });
    res.json({ ok: true, world: existing });
  });

  app.post('/api/worlds/:name/mutate', async (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const existing = store.worlds[clean] || createInitialWorld(clean);
    store.worlds[clean] = existing;

    const actor = resolveEffectiveActor(req, req.body?.username);
    const senderClientId = typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : undefined;
    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    const tx = Number(req.body?.tx);
    const ty = Number(req.body?.ty);

    if (
      !Number.isInteger(tx) ||
      !Number.isInteger(ty) ||
      tx < 0 ||
      ty < 0 ||
      tx >= WORLD_WIDTH ||
      ty >= WORLD_HEIGHT
    ) {
      res.status(400).json({ error: 'Invalid tile coordinates' });
      return;
    }

    if (!canEditWorldTile(existing, tx, ty, actor.username, actor.isMod, actor.canClaimRegisteredName)) {
      res.status(403).json({
        error: existing.invisibleLock
          ? 'Protected by an Invisible Lock!'
          : existing.owner
          ? `World locked by ${existing.owner}.`
          : 'This area is protected by a Lock.',
        world: existing,
      });
      return;
    }

    const idx = ty * WORLD_WIDTH + tx;
    const isProtectedSpawnTile =
      (tx === existing.spawnX && ty === existing.spawnY) ||
      (tx === existing.spawnX && ty === existing.spawnY + 1);
    const nowIso = new Date().toISOString();

    if (action === 'set_tile') {
      const tileId = typeof req.body?.tileId === 'string' ? req.body.tileId.trim().slice(0, 48) : '';
      if (!tileId || tileId === 'air' || tileId === 'white_door' || tileId === 'bedrock') {
        res.status(400).json({ error: 'Invalid tile item.' });
        return;
      }
      if (isProtectedSpawnTile || existing.tiles[idx] !== 'air') {
        res.status(409).json({ error: 'Tile already occupied.', world: existing });
        return;
      }

      if (tileId === 'world_lock' || tileId === 'titanium_lock') {
        if (existing.worldLockPos || existing.invisibleLock) {
          res.status(409).json({ error: 'This world already has a World Lock!', world: existing });
          return;
        }
        existing.owner = actor.username;
        existing.worldLockPos = { x: tx, y: ty };
        existing.worldLockId = tileId;
        existing.worldAccess = [];
        existing.worldClanAccess = [];
      } else if (isAreaLockId(tileId)) {
        const newRadius = AREA_LOCK_RADIUS[tileId] ?? 4;
        const lowUser = actor.canClaimRegisteredName ? actor.username.toLowerCase() : '';
        const overlapsOther = existing.smallLocks.some((l) => {
          const sameOwner = Boolean(lowUser && l.owner.toLowerCase() === lowUser);
          const hasAccess = Boolean(lowUser && (l.access || []).some((u) => u.toLowerCase() === lowUser));
          const hasClan = actor.canClaimRegisteredName && hasClanAccessList(l.clanAccess, actor.username);
          if (sameOwner || hasAccess || hasClan) return false;
          const otherR = l.radius ?? 4;
          return Math.abs(l.x - tx) <= newRadius + otherR && Math.abs(l.y - ty) <= newRadius + otherR;
        });
        if (overlapsOther) {
          res.status(409).json({ error: 'Too close to another builder’s Lock!', world: existing });
          return;
        }
        existing.smallLocks.push({
          x: tx,
          y: ty,
          owner: actor.username,
          lockId: tileId,
          radius: newRadius,
        });
        if (tileId === 'vending_lock') {
          if (!existing.vendingMachines) existing.vendingMachines = {};
          existing.vendingMachines[`${tx},${ty}`] = {
            owner: actor.username,
            itemId: null,
            stock: 0,
            currency: 'world_lock',
            priceLocks: 1,
            earnedWorldLocks: 0,
            earnedTitaniumLocks: 0,
          };
        }
      } else if (tileId === 'vending_machine') {
        if (!existing.vendingMachines) existing.vendingMachines = {};
        existing.vendingMachines[`${tx},${ty}`] = {
          owner: actor.username,
          itemId: null,
          stock: 0,
          currency: 'world_lock',
          priceLocks: 1,
          earnedWorldLocks: 0,
          earnedTitaniumLocks: 0,
        };
      }

      existing.tiles[idx] = tileId;
      existing.updatedAt = nowIso;
      const delta = {
        worldName: clean,
        action: 'set_tile',
        tx,
        ty,
        tileId,
        owner: existing.owner,
        worldLockPos: existing.worldLockPos,
        worldLockId: existing.worldLockId,
        worldAccess: existing.worldAccess,
        worldClanAccess: existing.worldClanAccess,
        smallLocks: existing.smallLocks,
        vendingMachines: existing.vendingMachines,
        updatedAt: nowIso,
      };
      broadcastWorldEvent(clean, 'world_delta', { delta }, senderClientId);
      scheduleSaveStore();
      res.json({ ok: true, delta });
      return;
    }

    if (action === 'break_tile') {
      const currentTile = existing.tiles[idx];
      if (isProtectedSpawnTile || !currentTile || currentTile === 'air' || currentTile === 'white_door' || currentTile === 'bedrock') {
        res.status(409).json({ error: 'Nothing breakable here.', world: existing });
        return;
      }
      const key = `${tx},${ty}`;
      const vend = existing.vendingMachines?.[key];
      if (
        (currentTile === 'vending_machine' || currentTile === 'vending_lock') &&
        vend &&
        ((vend.stock || 0) > 0 || (vend.earnedWorldLocks || 0) > 0 || (vend.earnedTitaniumLocks || 0) > 0)
      ) {
        res.status(409).json({ error: 'Withdraw items and locks from vending machine first.', world: existing });
        return;
      }

      existing.tiles[idx] = 'air';
      if (currentTile === 'world_lock' || currentTile === 'titanium_lock') {
        existing.owner = null;
        existing.worldLockPos = null;
        existing.worldLockId = null;
        existing.worldAccess = [];
        existing.worldClanAccess = [];
      } else if (isAreaLockId(currentTile)) {
        existing.smallLocks = existing.smallLocks.filter((l) => !(l.x === tx && l.y === ty));
      }
      if ((currentTile === 'vending_machine' || currentTile === 'vending_lock') && existing.vendingMachines) {
        delete existing.vendingMachines[key];
      }
      if (currentTile === 'sign_block' && existing.signs) {
        delete existing.signs[key];
      }
      existing.updatedAt = nowIso;
      const delta = {
        worldName: clean,
        action: 'break_tile',
        tx,
        ty,
        tileId: 'air',
        owner: existing.owner,
        worldLockPos: existing.worldLockPos,
        worldLockId: existing.worldLockId,
        worldAccess: existing.worldAccess,
        worldClanAccess: existing.worldClanAccess,
        smallLocks: existing.smallLocks,
        vendingMachines: existing.vendingMachines,
        signs: existing.signs,
        updatedAt: nowIso,
      };
      broadcastWorldEvent(clean, 'world_delta', { delta }, senderClientId);
      scheduleSaveStore();
      res.json({ ok: true, delta });
      return;
    }

    if (action === 'plant_tree' || action === 'splice_tree') {
      const seedId = typeof req.body?.seedId === 'string' ? req.body.seedId.trim().slice(0, 48) : '';
      const growRaw = Number(req.body?.growDurationMs);
      const growDurationMs = Number.isFinite(growRaw) ? Math.max(1500, Math.min(300000, Math.floor(growRaw))) : 7000;
      if (!seedId) {
        res.status(400).json({ error: 'Missing seedId' });
        return;
      }
      const existingTreeIdx = existing.trees.findIndex((t) => t.x === tx && t.y === ty);
      const treeEntry: PlantedTree = {
        x: tx,
        y: ty,
        seedId,
        plantedAt: Date.now(),
        growDurationMs,
      };
      if (existingTreeIdx >= 0) {
        existing.trees[existingTreeIdx] = treeEntry;
      } else {
        existing.trees.push(treeEntry);
      }
      existing.updatedAt = nowIso;
      const delta = {
        worldName: clean,
        action,
        tx,
        ty,
        tree: treeEntry,
        updatedAt: nowIso,
      };
      broadcastWorldEvent(clean, 'world_delta', { delta }, senderClientId);
      scheduleSaveStore();
      res.json({ ok: true, delta });
      return;
    }

    if (action === 'harvest_tree') {
      const before = existing.trees.length;
      existing.trees = existing.trees.filter((t) => !(t.x === tx && t.y === ty));
      if (existing.trees.length === before) {
        res.status(404).json({ error: 'Tree already harvested.', world: existing });
        return;
      }
      existing.updatedAt = nowIso;
      const delta = {
        worldName: clean,
        action: 'harvest_tree',
        tx,
        ty,
        removeTreeAt: { x: tx, y: ty },
        updatedAt: nowIso,
      };
      broadcastWorldEvent(clean, 'world_delta', { delta }, senderClientId);
      scheduleSaveStore();
      res.json({ ok: true, delta });
      return;
    }

    res.status(400).json({ error: 'Unknown mutation action.' });
  });

  app.put('/api/worlds/:name', async (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const existing = store.worlds[clean] || createInitialWorld(clean);
    const body = req.body;
    const senderClientId = typeof body?.clientId === 'string' ? body.clientId : undefined;
    const settingsOnly = Boolean(body?.settingsOnly);

    const actor = resolveEffectiveActor(req, body?.username);
    const authLower = actor.canClaimRegisteredName ? actor.username.toLowerCase() : '';
    const hasInvisibleOwner = Boolean(existing.invisibleLock || INVISIBLE_OWNED_WORLDS[clean]);
    const isWorldPrivileged =
      actor.isMod ||
      Boolean(
        authLower &&
          ((existing.owner && existing.owner.toLowerCase() === authLower) ||
            (existing.worldAccess || []).some((u) => u.toLowerCase() === authLower) ||
            hasWorldClanAccess(existing, actor.username)),
      );

    if (hasInvisibleOwner && !isWorldPrivileged) {
      res.status(403).json({ error: 'Protected by an Invisible Lock!' });
      return;
    }
    if ((existing.worldLockPos || existing.owner) && !isWorldPrivileged) {
      res.status(403).json({ error: `Locked by ${existing.owner}!` });
      return;
    }

    if (!settingsOnly && Array.isArray(body?.tiles) && body.tiles.length === WORLD_WIDTH * WORLD_HEIGHT) {
      existing.tiles = body.tiles;
      existing.tiles[existing.spawnY * WORLD_WIDTH + existing.spawnX] = 'white_door';
      if (existing.spawnY + 1 < WORLD_HEIGHT) {
        existing.tiles[(existing.spawnY + 1) * WORLD_WIDTH + existing.spawnX] = 'bedrock';
      }
      if (body?.vendingMachines && typeof body.vendingMachines === 'object') {
        if (!existing.vendingMachines) existing.vendingMachines = {};
        for (const [k, rawVend] of Object.entries(body.vendingMachines as Record<string, unknown>)) {
          if (existing.vendingMachines[k]) continue;
          const [kx, ky] = k.split(',').map(Number);
          if (!Number.isInteger(kx) || !Number.isInteger(ky) || kx < 0 || ky < 0 || kx >= WORLD_WIDTH || ky >= WORLD_HEIGHT) {
            continue;
          }
          const tid = existing.tiles[ky * WORLD_WIDTH + kx];
          if (tid !== 'vending_machine' && tid !== 'vending_lock') continue;
          const rawOwner =
            rawVend && typeof rawVend === 'object' && typeof (rawVend as VendingMachineData).owner === 'string'
              ? (rawVend as VendingMachineData).owner.trim().slice(0, 24)
              : '';
          existing.vendingMachines[k] = {
            owner: actor.account?.username || rawOwner || existing.owner || 'Player',
            itemId: null,
            stock: 0,
            currency: 'world_lock',
            priceLocks: 1,
            earnedWorldLocks: 0,
            earnedTitaniumLocks: 0,
          };
        }
      }
      if (existing.vendingMachines) {
        for (const k of Object.keys(existing.vendingMachines)) {
          const [kx, ky] = k.split(',').map(Number);
          const tid = existing.tiles[ky * WORLD_WIDTH + kx];
          if (tid !== 'vending_machine' && tid !== 'vending_lock') {
            delete existing.vendingMachines[k];
          }
        }
      }
      if (existing.signs) {
        for (const k of Object.keys(existing.signs)) {
          const [kx, ky] = k.split(',').map(Number);
          if (existing.tiles[ky * WORLD_WIDTH + kx] !== 'sign_block') {
            delete existing.signs[k];
          }
        }
      }
    }
    if (!settingsOnly && Array.isArray(body?.bgTiles) && body.bgTiles.length === WORLD_WIDTH * WORLD_HEIGHT) {
      existing.bgTiles = body.bgTiles;
    }
    if (!settingsOnly && Array.isArray(body?.trees)) {
      existing.trees = body.trees;
    }
    if (hasInvisibleOwner) {
      existing.owner = INVISIBLE_OWNED_WORLDS[clean] || existing.owner;
      existing.invisibleLock = true;
      existing.worldLockPos = null;
      existing.worldLockId = null;
    } else if (!settingsOnly) {
      if (body?.owner !== undefined) {
        existing.owner = body.owner;
      }
      if (body?.worldLockPos !== undefined) {
        existing.worldLockPos = body.worldLockPos;
      }
      if (body?.worldLockId !== undefined) {
        existing.worldLockId = body.worldLockId;
      }
    }
    if (Array.isArray(body?.worldAccess)) {
      existing.worldAccess = body.worldAccess.filter((n: unknown) => typeof n === 'string').slice(0, 24);
    }
    if (Array.isArray(body?.worldClanAccess)) {
      existing.worldClanAccess = body.worldClanAccess
        .filter((cid: unknown): cid is string => typeof cid === 'string' && Boolean(store.clans?.[cid]))
        .slice(0, 16);
    }
    if (Array.isArray(body?.smallLocks)) {
      existing.smallLocks = body.smallLocks;
    }
    if (
      body?.theme === 'winter' ||
      body?.theme === 'meadow' ||
      body?.theme === 'cavern' ||
      body?.theme === 'sky'
    ) {
      existing.theme = body.theme;
    }
    existing.updatedAt = new Date().toISOString();
    store.worlds[clean] = existing;
    if (settingsOnly) {
      broadcastWorldEvent(
        clean,
        'world_delta',
        {
          delta: {
            worldName: clean,
            action: 'settings',
            worldAccess: existing.worldAccess,
            worldClanAccess: existing.worldClanAccess,
            smallLocks: existing.smallLocks,
            theme: existing.theme,
            updatedAt: existing.updatedAt,
          },
        },
        senderClientId,
      );
    } else {
      broadcastWorldEvent(clean, 'world_update', { world: existing }, senderClientId);
    }
    scheduleSaveStore();
    res.json({ world: existing });
  });

  const EXE_CACHE_PATH = path.join(DATA_DIR, 'Breaworlds 2.exe');
  const LAUNCHER_SRC_PATH = path.join(__dirname, 'desktop', 'launcher-bun.ts');
  let exeBuildPromise: Promise<string | null> | null = null;

  const ensureWindowsExe = async (): Promise<string | null> => {
    const rootExe = path.join(__dirname, 'Breaworlds 2.exe');
    try {
      const st = await fs.stat(rootExe);
      if (st.size > 1024) return rootExe;
    } catch {
      // not prebuilt at root
    }

    let needRebuild = false;
    try {
      const [exeStat, srcStat] = await Promise.all([
        fs.stat(EXE_CACHE_PATH),
        fs.stat(LAUNCHER_SRC_PATH),
      ]);
      if (exeStat.size < 1024 || srcStat.mtimeMs > exeStat.mtimeMs) {
        needRebuild = true;
      } else {
        return EXE_CACHE_PATH;
      }
    } catch {
      needRebuild = true;
    }

    if (!needRebuild) return EXE_CACHE_PATH;
    if (exeBuildPromise) return exeBuildPromise;

    exeBuildPromise = (async () => {
      try {
        await fs.mkdir(DATA_DIR, { recursive: true });
        await execFileAsync(
          'bun',
          [
            'build',
            LAUNCHER_SRC_PATH,
            '--compile',
            '--target=bun-windows-x64',
            '--windows-hide-console',
            '--outfile',
            EXE_CACHE_PATH,
          ],
          { timeout: 45000 },
        );
        const st = await fs.stat(EXE_CACHE_PATH);
        return st.size > 1024 ? EXE_CACHE_PATH : null;
      } catch (err) {
        console.error('Failed to compile Breaworlds 2.exe:', err);
        return null;
      } finally {
        exeBuildPromise = null;
      }
    })();

    return exeBuildPromise;
  };

  app.get(['/api/download/exe', '/download/breaworlds2.exe', '/Breaworlds%202.exe'], async (_req, res) => {
    const exePath = await ensureWindowsExe();
    if (!exePath) {
      res.status(503).json({
        error: 'Windows .exe builder is currently unavailable on this host.',
      });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
    res.setHeader('Cache-Control', 'no-cache');
    res.download(exePath, 'Breaworlds 2.exe');
  });

  const resolveAndroidApk = async (): Promise<string | null> => {
    const candidates = [
      path.join(__dirname, 'Breaworlds 2.apk'),
      path.join(__dirname, 'Breaworlds-2.apk'),
      path.join(DATA_DIR, 'Breaworlds 2.apk'),
      path.join(__dirname, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'Breaworlds 2.apk'),
      path.join(__dirname, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'Breaworlds 2.apk'),
      path.join(__dirname, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
    ];
    for (const p of candidates) {
      try {
        const st = await fs.stat(p);
        if (st.size < 10000) continue;
        const fh = await fs.open(p, 'r');
        try {
          const magic = Buffer.alloc(4);
          await fh.read(magic, 0, 4, 0);
          if (magic[0] === 0x50 && magic[1] === 0x4b && magic[2] === 0x03 && magic[3] === 0x04) {
            return p;
          }
        } finally {
          await fh.close();
        }
      } catch {
        // try next candidate
      }
    }
    return null;
  };

  const resolveExternalApkUrl = (): string | null => {
    const raw = process.env.ANDROID_APK_URL?.trim();
    if (!raw || !/^https?:\/\/.+\.apk(\?.*)?$/i.test(raw)) {
      return null;
    }
    return raw;
  };

  app.get('/api/download/status', async (_req, res) => {
    const localApk = await resolveAndroidApk();
    const externalApkUrl = resolveExternalApkUrl();
    res.json({
      exeAvailable: true,
      apkAvailable: Boolean(localApk || externalApkUrl),
      apkSource: localApk ? 'local' : externalApkUrl ? 'release' : 'source',
    });
  });

  app.get(['/api/download/apk', '/download/breaworlds2.apk', '/Breaworlds%202.apk'], async (_req, res) => {
    const localApk = await resolveAndroidApk();
    if (localApk) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.download(localApk, 'Breaworlds 2.apk');
      return;
    }
    const externalApkUrl = resolveExternalApkUrl();
    if (externalApkUrl) {
      res.redirect(302, externalApkUrl);
      return;
    }
    res.status(404).json({
      available: false,
      error: 'Signed Breaworlds 2.apk is not attached yet. Please install from the browser menu.',
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (process.env.NODE_ENV !== 'production') {
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(
        [
          'export class ErrorOverlay {}',
          'export function createHotContext() {',
          '  return {',
          '    data: {},',
          '    accept() {},',
          '    acceptExports() {},',
          '    dispose() {},',
          '    prune() {},',
          '    decline() {},',
          '    invalidate() {},',
          '    on() {},',
          '    off() {},',
          '    send() {},',
          '  };',
          '}',
          'export function injectQuery(url) { return url; }',
          'const sheetsMap = new Map();',
          'export function updateStyle(id, content) {',
          '  let style = sheetsMap.get(id);',
          '  if (!style) {',
          '    style = document.createElement("style");',
          '    style.setAttribute("type", "text/css");',
          '    style.setAttribute("data-vite-dev-id", id);',
          '    style.textContent = content;',
          '    document.head.appendChild(style);',
          '  } else {',
          '    style.textContent = content;',
          '  }',
          '  sheetsMap.set(id, style);',
          '}',
          'export function removeStyle(id) {',
          '  const style = sheetsMap.get(id);',
          '  if (style) {',
          '    style.remove();',
          '    sheetsMap.delete(id);',
          '  }',
          '}',
        ].join('\n'),
      );
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws: WebSocket) => {
    let currentSub: WsSubscriber | null = null;

    const detachCurrent = () => {
      if (!currentSub) return;
      const oldWorld = currentSub.worldName;
      const cid = currentSub.clientId;
      worldWsClients.get(oldWorld)?.delete(currentSub);
      if (cid && !hasActiveTransport(oldWorld, cid) && worldPlayers.get(oldWorld)?.delete(cid)) {
        broadcastWorldEvent(oldWorld, 'players', { players: pruneAndGetPlayers(oldWorld) });
      }
      currentSub = null;
    };

    ws.on('pong', () => {
      if (currentSub) {
        currentSub.isAlive = true;
        const p = worldPlayers.get(currentSub.worldName)?.get(currentSub.clientId);
        if (p) p.lastSeen = Date.now();
      }
    });

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown> | null = null;
      try {
        msg = JSON.parse(rawBuf.toString('utf8'));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      const msgType = msg.type;

      if (msgType === 'ping') {
        if (currentSub) {
          currentSub.isAlive = true;
          const p = worldPlayers.get(currentSub.worldName)?.get(currentSub.clientId);
          if (p) p.lastSeen = Date.now();
        }
        sendWsPayload(ws, 'pong', { ts: Date.now() });
        return;
      }

      if (msgType === 'join') {
        const rawWorld = typeof msg.world === 'string' ? msg.world : 'START';
        const cleanWorld = rawWorld.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
        const clientId = typeof msg.clientId === 'string' ? msg.clientId.slice(0, 64) : '';
        if (!clientId) return;

        const token = typeof msg.token === 'string' ? msg.token.trim() : '';
        const sessionUserKey = token && !token.startsWith('local_') ? store.sessions[token] : undefined;
        const account = sessionUserKey ? store.accounts[sessionUserKey] || null : null;
        const reqUsername = typeof msg.username === 'string' ? msg.username.trim().slice(0, 24) : 'Player';
        const username = account?.username || reqUsername || 'Player';

        const ban = store.bannedUsers?.[username.toLowerCase()];
        if (ban) {
          sendWsPayload(ws, 'force_kick', {
            kind: 'ban',
            by: ban.bannedBy,
            reason: ban.reason,
          });
          ws.close();
          return;
        }

        if (currentSub && (currentSub.worldName !== cleanWorld || currentSub.clientId !== clientId)) {
          detachCurrent();
        }

        removeClientFromOtherWorlds(clientId, cleanWorld);

        if (!worldWsClients.has(cleanWorld)) {
          worldWsClients.set(cleanWorld, new Set());
        }
        if (!currentSub) {
          currentSub = {
            clientId,
            username,
            worldName: cleanWorld,
            account,
            ws,
            isAlive: true,
          };
          worldWsClients.get(cleanWorld)!.add(currentSub);
        } else {
          currentSub.username = username;
          currentSub.account = account;
          currentSub.isAlive = true;
        }

        if (!store.worlds[cleanWorld]) {
          store.worlds[cleanWorld] = createInitialWorld(cleanWorld);
          scheduleSaveStore();
        }

        const x = typeof msg.x === 'number' && Number.isFinite(msg.x) ? msg.x : store.worlds[cleanWorld].spawnX * 36;
        const y = typeof msg.y === 'number' && Number.isFinite(msg.y) ? msg.y : store.worlds[cleanWorld].spawnY * 36;
        const facing: 1 | -1 = msg.facing === -1 ? -1 : 1;
        const wearables =
          msg.wearables && typeof msg.wearables === 'object'
            ? {
                hat: typeof (msg.wearables as Record<string, unknown>).hat === 'string' ? (msg.wearables as Record<string, string>).hat : null,
                wings: typeof (msg.wearables as Record<string, unknown>).wings === 'string' ? (msg.wearables as Record<string, string>).wings : null,
                tool: typeof (msg.wearables as Record<string, unknown>).tool === 'string' ? (msg.wearables as Record<string, string>).tool : null,
              }
            : { hat: null, wings: null, tool: null };

        if (!worldPlayers.has(cleanWorld)) {
          worldPlayers.set(cleanWorld, new Map());
        }
        const liveClan = getPlayerClan(username);
        const skin = sanitizeSkinColor(msg.skinColor) || store.accounts[username.toLowerCase()]?.profile?.skinColor;
        const liveEntry: LivePlayer = {
          id: clientId,
          username,
          clanTag: liveClan ? liveClan.tag : null,
          ...(skin ? { skinColor: skin } : {}),
          x,
          y,
          facing,
          punching: false,
          wearables,
          lastSeen: Date.now(),
        };
        worldPlayers.get(cleanWorld)!.set(clientId, liveEntry);

        const currentPlayers = pruneAndGetPlayers(cleanWorld);
        sendWsPayload(ws, 'players', { players: currentPlayers });
        broadcastWorldEvent(cleanWorld, 'players', { players: currentPlayers }, clientId);

        const history = worldChats.get(cleanWorld) || [];
        if (history.length > 0) {
          sendWsPayload(ws, 'chat_history', { messages: history.slice(-20) });
        }
        if (liveClan) {
          const clanHistory = clanChats.get(liveClan.id) || [];
          if (clanHistory.length > 0) {
            sendWsPayload(ws, 'clan_chat_history', { messages: clanHistory.slice(-25) });
          }
        }
        return;
      }

      if (msgType === 'presence' && currentSub) {
        currentSub.isAlive = true;
        const wName = currentSub.worldName;
        if (!worldPlayers.has(wName)) {
          worldPlayers.set(wName, new Map());
        }
        const pMap = worldPlayers.get(wName)!;
        const prev = pMap.get(currentSub.clientId);
        const liveClan = getPlayerClan(currentSub.username);
        const skin =
          sanitizeSkinColor(msg.skinColor) ||
          store.accounts[currentSub.username.toLowerCase()]?.profile?.skinColor;
        const wearables =
          msg.wearables && typeof msg.wearables === 'object'
            ? {
                hat: typeof (msg.wearables as Record<string, unknown>).hat === 'string' ? (msg.wearables as Record<string, string>).hat : null,
                wings: typeof (msg.wearables as Record<string, unknown>).wings === 'string' ? (msg.wearables as Record<string, string>).wings : null,
                tool: typeof (msg.wearables as Record<string, unknown>).tool === 'string' ? (msg.wearables as Record<string, string>).tool : null,
              }
            : prev?.wearables || { hat: null, wings: null, tool: null };

        const liveEntry: LivePlayer = {
          id: currentSub.clientId,
          username: currentSub.username,
          clanTag: liveClan ? liveClan.tag : null,
          ...(skin ? { skinColor: skin } : {}),
          x: typeof msg.x === 'number' && Number.isFinite(msg.x) ? msg.x : prev?.x || 0,
          y: typeof msg.y === 'number' && Number.isFinite(msg.y) ? msg.y : prev?.y || 0,
          facing: msg.facing === -1 ? -1 : 1,
          punching: Boolean(msg.punching),
          wearables,
          lastSeen: Date.now(),
        };
        pMap.set(currentSub.clientId, liveEntry);
        broadcastWorldEvent(wName, 'player_state', { player: liveEntry }, currentSub.clientId);
      }
    });

    ws.on('close', detachCurrent);
    ws.on('error', detachCurrent);
  });

  const wsHeartbeat = setInterval(() => {
    for (const [wName, subs] of worldWsClients.entries()) {
      for (const sub of subs) {
        if (!sub.isAlive) {
          subs.delete(sub);
          try {
            sub.ws.terminate();
          } catch {
            // ignore
          }
          if (!hasActiveTransport(wName, sub.clientId) && worldPlayers.get(wName)?.delete(sub.clientId)) {
            broadcastWorldEvent(wName, 'players', { players: pruneAndGetPlayers(wName) });
          }
          continue;
        }
        sub.isAlive = false;
        try {
          sub.ws.ping();
        } catch {
          subs.delete(sub);
        }
      }
    }
  }, 15000);
  wsHeartbeat.unref?.();

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname === '/ws' || pathname === '/api/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Breaworlds 2 server listening on http://0.0.0.0:${PORT}`);
    void ensureWindowsExe();
  });

  const flushAndExit = () => {
    if (!saveDebounceTimer) {
      process.exit(0);
      return;
    }
    void saveStore().finally(() => process.exit(0));
  };
  process.once('SIGINT', flushAndExit);
  process.once('SIGTERM', flushAndExit);
}

startServer().catch((err) => {
  console.error('Failed to start Breaworlds 2 server:', err);
  process.exit(1);
});
