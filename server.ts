import dotenv from 'dotenv';
dotenv.config();
import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import {
  ALL_QUESTS_BONUS_REWARD,
  DAILY_LOGIN_REWARDS,
  generateDailyQuestsForDate,
  getNextLoginDayNumber,
  getUtcDateKey,
  normalizePlayerDailyState,
  type PlayerDailyState,
  type QuestTaskKind,
} from './src/game/quests.ts';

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
  daily?: PlayerDailyState;
  friends?: string[];
  friendRequests?: string[];
  createdAt: string;
}

interface TradeOfferState {
  username: string;
  items: Record<string, number>;
  gems: number;
  confirmed: boolean;
}

interface TradeSessionState {
  id: string;
  status: 'pending' | 'open' | 'completed' | 'cancelled';
  a: TradeOfferState;
  b: TradeOfferState;
  updatedAt: number;
}

interface PlayerReportRecord {
  id: string;
  reporter: string;
  target: string;
  world: string;
  reason: string;
  note?: string;
  timestamp: number;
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
const STUDIO_STAFF_ACCOUNTS = new Set(['mailbox', 'bitdawn', 'dan']);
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

const DEFAULT_BANNED_WORLDS: Record<string, { reason: string; bannedBy: string }> = {
  TEST: {
    reason: 'Mods only',
    bannedBy: 'Bitdawn',
  },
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
  if (key === 'dan') {
    const val = process.env.DAN_PASSWORD?.trim();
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

interface BannedWorldRecord {
  worldName: string;
  reason: string;
  bannedBy: string;
  bannedAt: number;
}

interface StoreData {
  accounts: Record<string, StoredAccount>;
  sessions: Record<string, string>;
  worlds: Record<string, StoredWorld>;
  clans?: Record<string, StoredClan>;
  bannedUsers?: Record<string, BannedUserRecord>;
  bannedWorlds?: Record<string, BannedWorldRecord>;
  mutedUsers?: Record<string, MutedUserRecord>;
  reports?: PlayerReportRecord[];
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
  bannedWorlds: {},
  mutedUsers: {},
  reports: [],
};

const STORE_TMP_PATH = `${STORE_PATH}.tmp`;
const STORE_BAK_PATH = `${STORE_PATH}.bak`;

function parseStoreJson(raw: string): StoreData {
  const parsed = JSON.parse(raw) as StoreData;
  return {
    accounts: parsed.accounts || {},
    sessions: parsed.sessions || {},
    worlds: parsed.worlds || {},
    clans: parsed.clans || {},
    bannedUsers: parsed.bannedUsers || {},
    bannedWorlds: parsed.bannedWorlds || {},
    mutedUsers: parsed.mutedUsers || {},
    reports: Array.isArray(parsed.reports) ? parsed.reports : [],
  };
}

async function loadStore(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  let loaded: StoreData | null = null;
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    loaded = parseStoreJson(raw);
  } catch {
    try {
      const bakRaw = await fs.readFile(STORE_BAK_PATH, 'utf8');
      loaded = parseStoreJson(bakRaw);
      console.warn('Recovered Breaworlds 2 store from backup file.');
    } catch {
      loaded = null;
    }
  }
  store = loaded || {
    accounts: {},
    sessions: {},
    worlds: {},
    clans: {},
    bannedUsers: {},
    bannedWorlds: {},
    mutedUsers: {},
    reports: [],
  };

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
  if (!store.bannedWorlds) store.bannedWorlds = {};
  for (const [wName, banInfo] of Object.entries(DEFAULT_BANNED_WORLDS)) {
    if (!store.bannedWorlds[wName]) {
      store.bannedWorlds[wName] = {
        worldName: wName,
        reason: banInfo.reason,
        bannedBy: banInfo.bannedBy,
        bannedAt: Date.now(),
      };
      dirty = true;
    }
  }
  for (const key of STUDIO_STAFF_ACCOUNTS) {
    const displayName = key === 'mailbox' ? 'Mailbox' : key === 'bitdawn' ? 'Bitdawn' : 'dan';
    const isFounderBonus = STUDIO_GEM_BONUS_ACCOUNTS.has(key);
    const envPw = getStudioPasswordFromEnv(key);
    let acc = store.accounts[key];
    if (!acc) {
      const salt = crypto.randomBytes(16).toString('hex');
      acc = {
        username: displayName,
        email: `${key}@bitdawn.local`,
        passwordHash: envPw ? hashPassword(envPw, salt) : null,
        salt,
        studioGemBonusApplied: isFounderBonus,
        profile: {
          username: displayName,
          email: `${key}@bitdawn.local`,
          gems: isFounderBonus ? STUDIO_GEM_BONUS_AMOUNT : STARTER_GEMS,
          inventory: defaultStarterInventory(),
          wearables: { hat: null, wings: null, tool: null },
          discoveredSplices: [],
          createdAt: new Date().toISOString(),
        },
      };
      store.accounts[key] = acc;
      dirty = true;
    } else {
      if (isFounderBonus && (!acc.studioGemBonusApplied || (acc.profile.gems || 0) < STUDIO_GEM_BONUS_AMOUNT)) {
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
let storeDirtySinceLastWrite = false;

function saveStore(): Promise<void> {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
  storeDirtySinceLastWrite = false;
  saveQueue = saveQueue
    .catch(() => {})
    .then(async () => {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const payload = JSON.stringify(store);
      await fs.writeFile(STORE_TMP_PATH, payload, 'utf8');
      try {
        await fs.copyFile(STORE_PATH, STORE_BAK_PATH);
      } catch {
        // first write may not have an existing store file yet
      }
      await fs.rename(STORE_TMP_PATH, STORE_PATH);
    });
  return saveQueue;
}

function scheduleSaveStore(delayMs = 80): void {
  storeDirtySinceLastWrite = true;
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
  return STUDIO_STAFF_ACCOUNTS.has(account.username.toLowerCase());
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
    daily: normalizePlayerDailyState(profile.daily),
    friends: Array.isArray(profile.friends) ? profile.friends : [],
    friendRequests: Array.isArray(profile.friendRequests) ? profile.friendRequests : [],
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
    if (STUDIO_STAFF_ACCOUNTS.has(key)) {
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

    if (STUDIO_STAFF_ACCOUNTS.has(key)) {
      const envPw = getStudioPasswordFromEnv(key);
      if (!envPw && account.passwordHash === null) {
        res.status(403).json({
          error: `Studio password is not configured on the server yet. Set ${key.toUpperCase()}_PASSWORD in Secrets.`,
        });
        return;
      }
      const expectedHash = envPw ? hashPassword(envPw, account.salt) : account.passwordHash!;
      const expectedBuf = Buffer.from(expectedHash, 'hex');
      const candidateRaw = hashPassword(passwordRaw, account.salt);
      const trimmedPw = passwordRaw.trim();
      const validRaw = crypto.timingSafeEqual(Buffer.from(candidateRaw, 'hex'), expectedBuf);
      const validTrimmed =
        !validRaw && trimmedPw.length > 0 && trimmedPw !== passwordRaw
          ? crypto.timingSafeEqual(Buffer.from(hashPassword(trimmedPw, account.salt), 'hex'), expectedBuf)
          : false;
      if (!validRaw && !validTrimmed) {
        res.status(401).json({ error: 'Incorrect password. Please try again.' });
        return;
      }
    } else if (account.passwordHash === null) {
      res.status(401).json({
        error: 'This account does not have a password set yet. Use Recover to generate a new password token.',
      });
      return;
    } else {
      const expectedBuf = Buffer.from(account.passwordHash, 'hex');
      const candidateRaw = hashPassword(passwordRaw, account.salt);
      const trimmedPw = passwordRaw.trim();
      const validRaw = crypto.timingSafeEqual(Buffer.from(candidateRaw, 'hex'), expectedBuf);
      const validTrimmed =
        !validRaw && trimmedPw.length > 0 && trimmedPw !== passwordRaw
          ? crypto.timingSafeEqual(Buffer.from(hashPassword(trimmedPw, account.salt), 'hex'), expectedBuf)
          : false;
      if (!validRaw && !validTrimmed) {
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
    if (found && !STUDIO_STAFF_ACCOUNTS.has(found.username.toLowerCase())) {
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
      const cleanedInv: Record<string, number> = {};
      for (const [k, v] of Object.entries(body.inventory as Record<string, unknown>)) {
        if (typeof k !== 'string' || k.length === 0 || k.length > 48) continue;
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) continue;
        cleanedInv[k] = Math.min(99999, Math.floor(n));
      }
      if (!cleanedInv.fist) cleanedInv.fist = 1;
      account.profile.inventory = cleanedInv;
    }
    if (body?.wearables && typeof body.wearables === 'object') {
      const w = body.wearables as Record<string, unknown>;
      account.profile.wearables = {
        hat: typeof w.hat === 'string' && w.hat ? w.hat.slice(0, 48) : null,
        wings: typeof w.wings === 'string' && w.wings ? w.wings.slice(0, 48) : null,
        tool: typeof w.tool === 'string' && w.tool ? w.tool.slice(0, 48) : null,
      };
    }
    if (Array.isArray(body?.discoveredSplices)) {
      account.profile.discoveredSplices = Array.from(
        new Set(
          body.discoveredSplices
            .filter((s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 64)
            .slice(0, 200),
        ),
      );
    }
    const nextSkin = sanitizeSkinColor(body?.skinColor);
    if (nextSkin) {
      account.profile.skinColor = nextSkin;
    }
    await saveStore();
    res.json({ player: withClanFields(account.profile) });
  });

  // ================= DAILY QUESTS & LOGIN BONUS ROUTES =================
  const VALID_QUEST_KINDS = new Set<QuestTaskKind>([
    'break_blocks',
    'place_blocks',
    'plant_seeds',
    'harvest_trees',
    'splice_seeds',
    'collect_gems',
    'visit_worlds',
  ]);

  app.get('/api/quests', (req, res) => {
    const todayKey = getUtcDateKey();
    const quests = generateDailyQuestsForDate(todayKey);
    const account = getAuthAccount(req);
    const daily = normalizePlayerDailyState(account?.profile.daily, todayKey);
    res.json({
      dateKey: todayKey,
      quests,
      loginRewards: DAILY_LOGIN_REWARDS,
      bonusReward: ALL_QUESTS_BONUS_REWARD,
      daily,
      nextLoginDay: getNextLoginDayNumber(daily, todayKey),
      player: account ? withClanFields(account.profile) : null,
    });
  });

  app.post('/api/quests/progress', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const todayKey = getUtcDateKey();
    const daily = normalizePlayerDailyState(account.profile.daily, todayKey);
    const deltas = req.body?.deltas && typeof req.body.deltas === 'object' ? (req.body.deltas as Record<string, unknown>) : {};
    for (const [k, rawVal] of Object.entries(deltas)) {
      if (!VALID_QUEST_KINDS.has(k as QuestTaskKind) || k === 'visit_worlds') continue;
      const inc = Math.max(0, Math.min(200, Math.floor(Number(rawVal) || 0)));
      if (inc > 0) {
        daily.progress[k as QuestTaskKind] = Math.min(9999, (daily.progress[k as QuestTaskKind] || 0) + inc);
      }
    }
    const visitedWorldRaw = typeof req.body?.worldVisited === 'string' ? req.body.worldVisited : '';
    const visitedClean = visitedWorldRaw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18);
    if (visitedClean && !daily.visitedWorlds.includes(visitedClean)) {
      daily.visitedWorlds.push(visitedClean);
      daily.progress.visit_worlds = daily.visitedWorlds.length;
    }
    account.profile.daily = daily;
    scheduleSaveStore();
    res.json({ ok: true, daily, dateKey: todayKey });
  });

  app.post('/api/quests/claim', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in with an online account to claim quest rewards.' });
      return;
    }
    const todayKey = getUtcDateKey();
    const daily = normalizePlayerDailyState(account.profile.daily, todayKey);
    const questId = typeof req.body?.questId === 'string' ? req.body.questId.trim() : '';
    const todaysQuests = generateDailyQuestsForDate(todayKey);
    const quest = todaysQuests.find((q) => q.id === questId);
    if (!quest) {
      res.status(404).json({ error: 'That quest is not active today.' });
      return;
    }
    if (daily.claimedQuestIds.includes(quest.id)) {
      res.status(409).json({ error: 'Quest reward already claimed today!' });
      return;
    }
    const currentProgress =
      quest.kind === 'visit_worlds'
        ? Math.max(daily.progress.visit_worlds || 0, daily.visitedWorlds.length)
        : daily.progress[quest.kind] || 0;
    if (currentProgress < quest.target) {
      res.status(400).json({ error: `Progress needed: ${currentProgress}/${quest.target}.` });
      return;
    }
    daily.claimedQuestIds.push(quest.id);
    account.profile.daily = daily;
    account.profile.gems = (account.profile.gems || 0) + quest.rewardGems;
    for (const ri of quest.rewardItems) {
      account.profile.inventory[ri.itemId] = (account.profile.inventory[ri.itemId] || 0) + ri.qty;
    }
    await saveStore();
    res.json({
      ok: true,
      quest,
      daily,
      player: withClanFields(account.profile),
    });
  });

  app.post('/api/quests/claim-all-bonus', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in with an online account to claim the Daily Master Chest.' });
      return;
    }
    const todayKey = getUtcDateKey();
    const daily = normalizePlayerDailyState(account.profile.daily, todayKey);
    if (daily.allBonusClaimed) {
      res.status(409).json({ error: 'Daily Master Chest already claimed today!' });
      return;
    }
    const todaysQuests = generateDailyQuestsForDate(todayKey);
    const allClaimed = todaysQuests.every((q) => daily.claimedQuestIds.includes(q.id));
    if (!allClaimed) {
      res.status(400).json({ error: 'Complete and claim all 4 daily quests first!' });
      return;
    }
    daily.allBonusClaimed = true;
    account.profile.daily = daily;
    account.profile.gems = (account.profile.gems || 0) + ALL_QUESTS_BONUS_REWARD.rewardGems;
    for (const ri of ALL_QUESTS_BONUS_REWARD.rewardItems) {
      account.profile.inventory[ri.itemId] = (account.profile.inventory[ri.itemId] || 0) + ri.qty;
    }
    await saveStore();
    res.json({
      ok: true,
      bonusReward: ALL_QUESTS_BONUS_REWARD,
      daily,
      player: withClanFields(account.profile),
    });
  });

  app.post('/api/quests/daily-login', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in with an online account to claim Daily Login Rewards.' });
      return;
    }
    const todayKey = getUtcDateKey();
    const daily = normalizePlayerDailyState(account.profile.daily, todayKey);
    if (daily.lastLoginClaimDate === todayKey) {
      res.status(409).json({ error: 'You already claimed today’s Daily Login Bonus!' });
      return;
    }
    const dayNumber = getNextLoginDayNumber(daily, todayKey);
    const reward = DAILY_LOGIN_REWARDS[dayNumber - 1] || DAILY_LOGIN_REWARDS[0];
    daily.loginStreak = dayNumber;
    daily.lastLoginClaimDate = todayKey;
    account.profile.daily = daily;
    account.profile.gems = (account.profile.gems || 0) + reward.rewardGems;
    for (const ri of reward.rewardItems) {
      account.profile.inventory[ri.itemId] = (account.profile.inventory[ri.itemId] || 0) + ri.qty;
    }
    await saveStore();
    res.json({
      ok: true,
      dayNumber,
      reward,
      daily,
      player: withClanFields(account.profile),
    });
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
    isMod?: boolean;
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
  const activeTrades = new Map<string, TradeSessionState>();

  const pruneExpiredTrades = () => {
    const cutoff = Date.now() - 5 * 60 * 1000;
    for (const [tid, t] of activeTrades.entries()) {
      if (t.updatedAt < cutoff) {
        activeTrades.delete(tid);
      }
    }
  };

  const findUserActiveTrade = (usernameLower: string): TradeSessionState | null => {
    pruneExpiredTrades();
    for (const t of activeTrades.values()) {
      if (
        (t.status === 'pending' || t.status === 'open') &&
        (t.a.username.toLowerCase() === usernameLower || t.b.username.toLowerCase() === usernameLower)
      ) {
        return t;
      }
    }
    return null;
  };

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
    const cutoff = now - 25000;
    for (const [id, p] of map.entries()) {
      if (p.lastSeen < cutoff && !hasActiveTransport(worldName, id)) {
        map.delete(id);
      }
    }
    return Array.from(map.values());
  };

  const pendingDisconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const scheduleDisconnectCheck = (worldName: string, clientId: string, delayMs = 2200) => {
    if (!clientId) return;
    const key = `${worldName}:${clientId}`;
    const existing = pendingDisconnectTimers.get(key);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      pendingDisconnectTimers.delete(key);
      if (hasActiveTransport(worldName, clientId)) return;
      const pMap = worldPlayers.get(worldName);
      const entry = pMap?.get(clientId);
      if (!entry) return;
      // If client sent HTTP presence recently, keep them alive via HTTP fallback pruning
      if (Date.now() - entry.lastSeen < Math.max(delayMs, 2500)) return;
      if (pMap?.delete(clientId)) {
        broadcastWorldEvent(worldName, 'players', { players: pruneAndGetPlayers(worldName) });
      }
    }, delayMs);
    timer.unref?.();
    pendingDisconnectTimers.set(key, timer);
  };

  const cancelDisconnectCheck = (worldName: string, clientId: string) => {
    const key = `${worldName}:${clientId}`;
    const existing = pendingDisconnectTimers.get(key);
    if (existing) {
      clearTimeout(existing);
      pendingDisconnectTimers.delete(key);
    }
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

  // ================= GUILD ROUTES =================
  const GUILD_CREATE_COST = 25000;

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
      res.status(401).json({ error: 'Log in with an account to join or create a guild.' });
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
      res.status(401).json({ error: 'Log in with an online account to create a guild.' });
      return;
    }
    if (getPlayerClan(account.username)) {
      res.status(400).json({ error: 'You are already in a guild. Leave your current guild first.' });
      return;
    }
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ') : '';
    const rawTag = typeof req.body?.tag === 'string' ? req.body.tag.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 120) : '';

    if (!/^[A-Za-z0-9 _-]{3,24}$/.test(rawName)) {
      res.status(400).json({ error: 'Guild name must be 3-24 characters (letters, numbers, spaces, - or _).' });
      return;
    }
    if (!/^[A-Z0-9]{2,5}$/.test(rawTag)) {
      res.status(400).json({ error: 'Guild tag must be 2-5 letters or numbers (e.g. FROST).' });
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
            ? `Guild tag [${rawTag}] is already taken.`
            : `Guild name "${rawName}" already exists.`,
      });
      return;
    }

    const currentGems = Math.max(0, Math.floor(account.profile.gems || 0));
    if (currentGems < GUILD_CREATE_COST) {
      res.status(400).json({
        error: `Need ${GUILD_CREATE_COST.toLocaleString()} Gems to create a Guild (you have ${currentGems.toLocaleString()}).`,
      });
      return;
    }

    account.profile.gems = currentGems - GUILD_CREATE_COST;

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
      sender: 'Guild',
      clanTag: clan.tag,
      text: `${account.username} founded [${clan.tag}] ${clan.name}!`,
      kind: 'clan',
      timestamp: Date.now(),
    });

    res.status(201).json({
      clan,
      costGems: GUILD_CREATE_COST,
      chatHistory: (clanChats.get(id) || []).slice(-30),
      player: withClanFields(account.profile),
    });
  });

  app.post('/api/clans/:id/join', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Log in with an online account to join a guild.' });
      return;
    }
    if (getPlayerClan(account.username)) {
      res.status(400).json({ error: 'You are already in a guild. Leave your current guild first.' });
      return;
    }
    const clan = store.clans?.[req.params.id];
    if (!clan) {
      res.status(404).json({ error: 'Guild not found.' });
      return;
    }
    if (clan.members.length >= 60) {
      res.status(400).json({ error: 'This guild has reached its 60 member cap.' });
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
      sender: 'Guild',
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
      res.status(404).json({ error: 'You are not in a guild.' });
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
      sender: 'Guild',
      clanTag: clan.tag,
      text: `${account.username} left the guild.`,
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
      res.status(404).json({ error: 'You are not in a guild.' });
      return;
    }
    const actor = clan.members.find((m) => m.username.toLowerCase() === account.username.toLowerCase());
    if (!actor || (actor.role !== 'leader' && actor.role !== 'officer')) {
      res.status(403).json({ error: 'Only the Guild Leader or Officers can manage the guild.' });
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
      res.status(404).json({ error: 'Member not found in your guild.' });
      return;
    }
    if (targetMember.username.toLowerCase() === account.username.toLowerCase()) {
      res.status(400).json({ error: 'Use Leave Guild instead.' });
      return;
    }

    if (action === 'promote' || action === 'demote') {
      if (actor.role !== 'leader') {
        res.status(403).json({ error: 'Only the Guild Leader can promote or demote members.' });
        return;
      }
      targetMember.role = action === 'promote' ? 'officer' : 'member';
      clan.updatedAt = new Date().toISOString();
      await saveStore();
      broadcastClanEvent(clan.id, 'clan_update', { clan });
      pushClanChat(clan.id, {
        id: `clansys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        sender: 'Guild',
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
        sender: 'Guild',
        clanTag: clan.tag,
        text: `${account.username} removed ${targetMember.username} from the guild.`,
        kind: 'clan',
        timestamp: Date.now(),
      });
      res.json({ clan });
      return;
    }

    res.status(400).json({ error: 'Unknown guild management action.' });
  });

  app.post('/api/clans/chat', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Log in with an online account to use guild chat.' });
      return;
    }
    const clan = getPlayerClan(account.username);
    if (!clan) {
      res.status(404).json({ error: 'Join or create a guild first to use guild chat.' });
      return;
    }
    const userKey = account.username.toLowerCase();
    if (store.bannedUsers?.[userKey]) {
      res.status(403).json({ error: 'You are banned from Breaworlds 2.' });
      return;
    }
    const mute = store.mutedUsers?.[userKey];
    if (mute && mute.until > Date.now() && !STUDIO_STAFF_ACCOUNTS.has(userKey)) {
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
      res.status(400).json({ error: 'Empty guild message.' });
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

  app.get('/api/clans/online', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in with an online account to view online guildmates.' });
      return;
    }
    const clan = getPlayerClan(account.username);
    if (!clan) {
      res.status(404).json({ error: 'You are not in a guild.' });
      return;
    }
    const memberSet = new Map(clan.members.map((m) => [m.username.toLowerCase(), m]));
    const onlineMap = new Map<string, { username: string; role: ClanRole; world: string }>();
    const allWorldNames = new Set<string>([
      ...worldPlayers.keys(),
      ...worldSubscribers.keys(),
      ...worldWsClients.keys(),
    ]);
    for (const wName of allWorldNames) {
      for (const p of pruneAndGetPlayers(wName)) {
        const key = p.username.toLowerCase();
        const mem = memberSet.get(key);
        if (mem && !onlineMap.has(key)) {
          onlineMap.set(key, { username: mem.username, role: mem.role, world: wName });
        }
      }
      const subs = worldSubscribers.get(wName);
      if (subs) {
        for (const sub of subs) {
          const key = sub.username.toLowerCase();
          const mem = memberSet.get(key);
          if (mem && !onlineMap.has(key)) {
            onlineMap.set(key, { username: mem.username, role: mem.role, world: wName });
          }
        }
      }
      const wsSubs = worldWsClients.get(wName);
      if (wsSubs) {
        for (const sub of wsSubs) {
          if (sub.ws.readyState !== WebSocket.OPEN) continue;
          const key = sub.username.toLowerCase();
          const mem = memberSet.get(key);
          if (mem && !onlineMap.has(key)) {
            onlineMap.set(key, { username: mem.username, role: mem.role, world: wName });
          }
        }
      }
    }
    res.json({
      clan: { id: clan.id, tag: clan.tag, name: clan.name },
      online: Array.from(onlineMap.values()),
    });
  });

  const findOnlineUserLocation = (targetLower: string): { username: string; world: string } | null => {
    const allWorldNames = new Set<string>([
      ...worldPlayers.keys(),
      ...worldSubscribers.keys(),
      ...worldWsClients.keys(),
    ]);
    for (const wName of allWorldNames) {
      for (const p of pruneAndGetPlayers(wName)) {
        if (p.username.toLowerCase() === targetLower) {
          return { username: p.username, world: wName };
        }
      }
      const subs = worldSubscribers.get(wName);
      if (subs) {
        for (const sub of subs) {
          if (sub.username.toLowerCase() === targetLower) {
            return { username: sub.username, world: wName };
          }
        }
      }
      const wsSubs = worldWsClients.get(wName);
      if (wsSubs) {
        for (const sub of wsSubs) {
          if (sub.ws.readyState === WebSocket.OPEN && sub.username.toLowerCase() === targetLower) {
            return { username: sub.username, world: wName };
          }
        }
      }
    }
    return null;
  };

  app.get('/api/worlds', (req, res) => {
    const authAcc = getAuthAccount(req);
    const modViewer = isModAccount(authAcc);
    const list = Object.values(store.worlds)
      .filter((w) => modViewer || !store.bannedWorlds?.[w.name])
      .map((w) => ({
        name: w.name,
        theme: w.theme,
        owner: w.invisibleLock ? null : w.owner,
        locked: w.invisibleLock ? false : Boolean(w.worldLockPos),
        banned: Boolean(store.bannedWorlds?.[w.name]),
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
        if (STUDIO_STAFF_ACCOUNTS.has(key) && !staffMap.has(key)) {
          staffMap.set(key, { username: p.username, world: wName });
        }
      }
      const subs = worldSubscribers.get(wName);
      if (subs) {
        for (const sub of subs) {
          const key = sub.username.toLowerCase();
          if (STUDIO_STAFF_ACCOUNTS.has(key) && !staffMap.has(key)) {
            staffMap.set(key, { username: sub.username, world: wName });
          }
        }
      }
      const wsSubs = worldWsClients.get(wName);
      if (wsSubs) {
        for (const sub of wsSubs) {
          if (sub.ws.readyState !== WebSocket.OPEN) continue;
          const key = sub.username.toLowerCase();
          if (STUDIO_STAFF_ACCOUNTS.has(key) && !staffMap.has(key)) {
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
    const authAcc = getAuthAccount(req);
    const modViewer = isModAccount(authAcc);
    const worldBan = store.bannedWorlds?.[clean];
    if (worldBan && !modViewer) {
      res.status(403).json({
        error: `World "${clean}" is banned by ${worldBan.bannedBy}: ${worldBan.reason} (Mods only).`,
        worldBanned: true,
        bannedBy: worldBan.bannedBy,
        reason: worldBan.reason,
      });
      return;
    }
    if (!store.worlds[clean]) {
      store.worlds[clean] = createInitialWorld(clean);
      await saveStore();
    }
    res.json({
      world: store.worlds[clean],
      players: pruneAndGetPlayers(clean),
      chatHistory: (worldChats.get(clean) || []).slice(-20),
      ...(worldBan ? { bannedWorld: worldBan } : {}),
    });
  });

  app.get('/api/worlds/:name/stream', (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const clientId = typeof req.query.clientId === 'string' ? req.query.clientId.slice(0, 64) : '';
    const streamToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const streamSessionKey = streamToken && !streamToken.startsWith('local_') ? store.sessions[streamToken] : undefined;
    const streamAcc = (streamSessionKey ? store.accounts[streamSessionKey] : null) || getAuthAccount(req);
    const streamIsMod = isModAccount(streamAcc);
    const username =
      streamAcc?.username ||
      (typeof req.query.username === 'string' ? req.query.username.slice(0, 24) : 'Player') ||
      'Player';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(':connected\n\n');

    if (clientId) {
      cancelDisconnectCheck(clean, clientId);
      removeClientFromOtherWorlds(clientId, clean);
    }

    if (!worldSubscribers.has(clean)) {
      worldSubscribers.set(clean, new Set());
    }
    const sub: StreamSubscriber = { clientId, username, worldName: clean, isMod: streamIsMod, res };
    const worldBan = store.bannedWorlds?.[clean];
    if (worldBan && !streamIsMod) {
      res.write(
        `event: force_kick\ndata: ${JSON.stringify({
          kind: 'world_ban',
          world: clean,
          by: worldBan.bannedBy,
          reason: worldBan.reason,
        })}\n\n`,
      );
      res.end();
      return;
    }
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
    }, 12000);

    req.on('close', () => {
      clearInterval(keepAlive);
      worldSubscribers.get(clean)?.delete(sub);
      if (clientId && !hasActiveTransport(clean, clientId)) {
        // Grace period prevents dropping player while upgrading from SSE to WebSocket
        scheduleDisconnectCheck(clean, clientId, 2200);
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
    if (store.bannedWorlds?.[clean] && !isModAccount(authAcc)) {
      res.status(403).json({ error: `World "${clean}" is banned (Mods only).`, worldBanned: true });
      return;
    }
    if (store.bannedUsers?.[username.toLowerCase()]) {
      res.status(403).json({ error: 'Banned' });
      return;
    }

    cancelDisconnectCheck(clean, clientId);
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

  app.post('/api/worlds/:name/leave', express.text({ type: 'text/plain', limit: '4kb' }), (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    let parsedBody: Record<string, unknown> | null =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    if (!parsedBody && typeof req.body === 'string') {
      try {
        parsedBody = JSON.parse(req.body) as Record<string, unknown>;
      } catch {
        parsedBody = null;
      }
    }
    const clientId = typeof parsedBody?.clientId === 'string' ? parsedBody.clientId.slice(0, 64) : '';
    if (clientId) {
      cancelDisconnectCheck(clean, clientId);
      const wsSubs = worldWsClients.get(clean);
      if (wsSubs) {
        for (const sub of wsSubs) {
          if (sub.clientId === clientId) {
            wsSubs.delete(sub);
            try {
              sub.ws.close();
            } catch {
              // ignore
            }
          }
        }
      }
      const sseSubs = worldSubscribers.get(clean);
      if (sseSubs) {
        for (const sub of sseSubs) {
          if (sub.clientId === clientId) {
            sseSubs.delete(sub);
            try {
              sub.res.end();
            } catch {
              // ignore
            }
          }
        }
      }
      if (worldPlayers.get(clean)?.delete(clientId)) {
        broadcastWorldEvent(clean, 'players', { players: pruneAndGetPlayers(clean) });
      }
    }
    res.json({ ok: true });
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
    if (store.bannedWorlds?.[clean] && !isModAccount(authAcc)) {
      res.status(403).json({ error: `World "${clean}" is banned (Mods only).`, worldBanned: true });
      return;
    }
    const userKey = username.toLowerCase();
    if (store.bannedUsers?.[userKey]) {
      res.status(403).json({ error: 'You are banned from Breaworlds 2.' });
      return;
    }
    const mute = store.mutedUsers?.[userKey];
    if (mute && mute.until > Date.now() && !STUDIO_STAFF_ACCOUNTS.has(userKey)) {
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
    if (store.bannedWorlds?.[clean] && !isModAccount(getAuthAccount(req))) {
      res.status(403).json({ error: `World "${clean}" is banned (Mods only).`, worldBanned: true });
      return;
    }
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
    if (store.bannedWorlds?.[clean] && !isModAccount(getAuthAccount(req))) {
      res.status(403).json({ error: `World "${clean}" is banned (Mods only).`, worldBanned: true });
      return;
    }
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
      res.status(403).json({ error: 'Only Studio Mods (Mailbox / Bitdawn / dan) can use /find.' });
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
    res.json({ ok: true, itemId, count, player: withClanFields(account.profile) });
  });

  app.post('/api/mod/command', async (req, res) => {
    const account = getAuthAccount(req);
    if (!isModAccount(account) || !account) {
      res.status(403).json({ error: 'Only Studio Mods (Mailbox / Bitdawn / dan) can use mod commands.' });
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

    if (!store.bannedUsers) store.bannedUsers = {};
    if (!store.bannedWorlds) store.bannedWorlds = {};
    if (!store.mutedUsers) store.mutedUsers = {};

    // Commands that operate on worlds or current world without needing a player target
    if (command === 'bannedworlds') {
      const worlds = Object.values(store.bannedWorlds).sort((a, b) => b.bannedAt - a.bannedAt);
      res.json({ ok: true, worlds });
      return;
    }

    if (command === 'reports') {
      const reports = (store.reports || []).slice(-12).reverse();
      res.json({ ok: true, reports });
      return;
    }

    if (command === 'banworld') {
      const cleanTargetWorld = targetRaw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18);
      if (!cleanTargetWorld) {
        res.status(400).json({ error: 'Usage: /banworld <WORLD_NAME> [reason]' });
        return;
      }
      store.bannedWorlds[cleanTargetWorld] = {
        worldName: cleanTargetWorld,
        reason,
        bannedBy: account.username,
        bannedAt: Date.now(),
      };
      // Force kick every non-mod visitor inside that world immediately; Studio Mods may remain or enter
      const kickPayload = {
        kind: 'world_ban',
        world: cleanTargetWorld,
        by: account.username,
        reason,
      };
      const sseSubs = worldSubscribers.get(cleanTargetWorld);
      if (sseSubs) {
        for (const sub of Array.from(sseSubs)) {
          if (sub.isMod) continue;
          try {
            sub.res.write(`event: force_kick\ndata: ${JSON.stringify(kickPayload)}\n\n`);
            sub.res.end();
          } catch {
            // ignore
          }
          sseSubs.delete(sub);
        }
      }
      const wsSubs = worldWsClients.get(cleanTargetWorld);
      if (wsSubs) {
        for (const sub of Array.from(wsSubs)) {
          if (isModAccount(sub.account)) continue;
          sendWsPayload(sub.ws, 'force_kick', kickPayload);
          try {
            sub.ws.close();
          } catch {
            // ignore
          }
          wsSubs.delete(sub);
        }
      }
      const activePlayers = worldPlayers.get(cleanTargetWorld);
      if (activePlayers) {
        for (const [cid, lp] of Array.from(activePlayers.entries())) {
          const lpAcc = store.accounts[lp.username.toLowerCase()];
          if (!isModAccount(lpAcc)) {
            activePlayers.delete(cid);
          }
        }
        broadcastWorldEvent(cleanTargetWorld, 'players', { players: pruneAndGetPlayers(cleanTargetWorld) });
      }
      await saveStore();
      broadcastAllWorldsEvent('chat', {
        message: {
          id: `mod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          sender: 'System',
          text: `World ${cleanTargetWorld} was banned by ${account.username} (${reason}).`,
          kind: 'system',
          timestamp: Date.now(),
        },
      });
      res.json({ ok: true, message: `Banned world ${cleanTargetWorld} (${reason}).` });
      return;
    }

    if (command === 'unbanworld') {
      const cleanTargetWorld = targetRaw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18);
      if (!cleanTargetWorld) {
        res.status(400).json({ error: 'Usage: /unbanworld <WORLD_NAME>' });
        return;
      }
      if (DEFAULT_BANNED_WORLDS[cleanTargetWorld]) {
        res.status(403).json({
          error: `World "${cleanTargetWorld}" is permanently banned (Mods Only).`,
        });
        return;
      }
      if (!store.bannedWorlds[cleanTargetWorld]) {
        res.status(404).json({ error: `World "${cleanTargetWorld}" is not banned.` });
        return;
      }
      delete store.bannedWorlds[cleanTargetWorld];
      await saveStore();
      res.json({ ok: true, message: `Unbanned world ${cleanTargetWorld}.` });
      return;
    }

    if (command === 'announce') {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 220) : '';
      if (!text) {
        res.status(400).json({ error: 'Usage: /announce <message>' });
        return;
      }
      const entry: ChatEntry = {
        id: `modann_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        sender: `MOD ${account.username}`,
        text,
        kind: 'sb',
        world: worldClean,
        timestamp: Date.now(),
      };
      broadcastAllWorldsEvent('super_broadcast', { message: entry });
      res.json({ ok: true, message: 'Sent global staff announcement!' });
      return;
    }

    if (command === 'clearworlddrops') {
      const w = store.worlds[worldClean];
      if (!w) {
        res.status(404).json({ error: 'World not found.' });
        return;
      }
      const clearedCount = Array.isArray(w.droppedItems) ? w.droppedItems.length : 0;
      w.droppedItems = [];
      w.updatedAt = new Date().toISOString();
      await saveStore();
      broadcastWorldEvent(worldClean, 'drops_update', { droppedItems: [] });
      res.json({ ok: true, message: `Cleared ${clearedCount} dropped item stacks in ${worldClean}.` });
      return;
    }

    if (!targetRaw) {
      res.status(400).json({ error: 'Specify a target player name.' });
      return;
    }
    const targetKey = targetRaw.toLowerCase();
    const isSelfMod = targetKey === account.username.toLowerCase();

    if (command === 'inspect') {
      const targetAcc = store.accounts[targetKey];
      const onlineLoc = findOnlineUserLocation(targetKey);
      if (!targetAcc && !onlineLoc) {
        res.status(404).json({ error: `No account or online player found for "${targetRaw}".` });
        return;
      }
      const clan = getPlayerClan(targetAcc?.username || onlineLoc?.username || targetRaw);
      const isBanned = Boolean(store.bannedUsers[targetKey]);
      const mute = store.mutedUsers[targetKey];
      const mutedMins = mute && mute.until > Date.now() ? Math.ceil((mute.until - Date.now()) / 60000) : 0;
      res.json({
        ok: true,
        info: {
          username: targetAcc?.username || onlineLoc?.username || targetRaw,
          onlineWorld: onlineLoc?.world || null,
          gems: targetAcc?.profile?.gems ?? null,
          clanTag: clan?.tag || null,
          clanName: clan?.name || null,
          uniqueItems: targetAcc ? Object.values(targetAcc.profile.inventory).filter((n) => n > 0).length : 0,
          isBanned,
          mutedMins,
        },
      });
      return;
    }

    if (command === 'givegems') {
      const targetAcc = store.accounts[targetKey];
      if (!targetAcc) {
        res.status(404).json({ error: `Player account "${targetRaw}" not found.` });
        return;
      }
      const amtRaw = Number(req.body?.amount);
      const amount = Number.isFinite(amtRaw) ? Math.floor(amtRaw) : 0;
      if (amount < 1 || amount > 10000000) {
        res.status(400).json({ error: 'Amount must be between 1 and 10,000,000 Gems.' });
        return;
      }
      targetAcc.profile.gems = (targetAcc.profile.gems || 0) + amount;
      await saveStore();
      const updatedProfile = withClanFields(targetAcc.profile);
      sendDirectEventToUser(targetKey, 'profile_sync', {
        player: updatedProfile,
        notice: `Mod ${account.username} gifted you +${amount.toLocaleString()} Gems!`,
      });
      res.json({
        ok: true,
        message: `Gifted +${amount.toLocaleString()} Gems to ${targetAcc.username}.`,
        ...(isSelfMod ? { player: updatedProfile } : {}),
      });
      return;
    }

    if (command === 'goto') {
      const loc = findOnlineUserLocation(targetKey);
      if (!loc) {
        res.status(404).json({ error: `${targetRaw} is not online right now.` });
        return;
      }
      res.json({ ok: true, targetWorld: loc.world, username: loc.username, message: `Warping to ${loc.username} in ${loc.world}...` });
      return;
    }

    if (command === 'pull') {
      const hitName = sendDirectEventToUser(targetKey, 'force_warp', {
        world: worldClean,
        by: account.username,
      });
      if (!hitName) {
        res.status(404).json({ error: `${displayTargetFromKey(targetRaw)} is not online right now.` });
        return;
      }
      pushWorldChat(worldClean, {
        id: `mod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        sender: 'System',
        text: `${account.username} summoned ${hitName} to ${worldClean}.`,
        kind: 'system',
        timestamp: Date.now(),
      });
      res.json({ ok: true, message: `Pulled ${hitName} into ${worldClean}!` });
      return;
    }

    if (command === 'warn') {
      const warnText = typeof req.body?.text === 'string' && req.body.text.trim() ? req.body.text.trim().slice(0, 140) : reason;
      const hitName = sendDirectEventToUser(targetKey, 'mod_warn', {
        by: account.username,
        message: warnText,
      });
      if (!hitName) {
        res.status(404).json({ error: `${targetRaw} is not online right now.` });
        return;
      }
      res.json({ ok: true, message: `Sent warning to ${hitName}.` });
      return;
    }

    if (STUDIO_STAFF_ACCOUNTS.has(targetKey)) {
      res.status(400).json({ error: 'Cannot moderate another Studio Staff member.' });
      return;
    }

    const displayTarget = store.accounts[targetKey]?.username || targetRaw;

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

    function displayTargetFromKey(raw: string): string {
      return store.accounts[raw.toLowerCase()]?.username || raw;
    }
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
    if (STUDIO_STAFF_ACCOUNTS.has(targetLower)) {
      res.status(403).json({ error: 'You cannot kick a Studio Staff member.' });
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

  // Lookup player's primary owned world for "Warp Main World" button
  app.get('/api/player/:username/main-world', (req, res) => {
    const targetRaw = String(req.params.username || '').trim().slice(0, 24);
    if (!targetRaw) {
      res.status(400).json({ error: 'Specify a player name.' });
      return;
    }
    res.status(403).json({
      ok: false,
      error: "You cannot visit other player's main worlds until in our next update.",
      fallbackWorld: 'TRADE',
    });
  });

  // Persistent Friend List & Live Friend Requests
  app.get('/api/friends', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in to use the Friends system.' });
      return;
    }
    const friendsList = Array.isArray(account.profile.friends) ? account.profile.friends : [];
    const incoming = Array.isArray(account.profile.friendRequests) ? account.profile.friendRequests : [];
    const friends = friendsList.map((fname) => {
      const loc = findOnlineUserLocation(fname.toLowerCase());
      return {
        username: store.accounts[fname.toLowerCase()]?.username || fname,
        onlineWorld: loc?.world || null,
      };
    });
    res.json({ ok: true, friends, incomingRequests: incoming });
  });

  app.post('/api/friends/request', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in with a registered account to add friends.' });
      return;
    }
    const targetRaw = typeof req.body?.targetUsername === 'string' ? req.body.targetUsername.trim().slice(0, 24) : '';
    if (!targetRaw) {
      res.status(400).json({ error: 'Specify a player name to add.' });
      return;
    }
    const targetKey = targetRaw.toLowerCase();
    if (targetKey === account.username.toLowerCase()) {
      res.status(400).json({ error: 'You cannot add yourself as a friend.' });
      return;
    }
    const targetAcc = store.accounts[targetKey];
    if (!targetAcc) {
      res.status(404).json({ error: `"${targetRaw}" is playing as a Guest. Only registered accounts can be added as friends.` });
      return;
    }

    if (!Array.isArray(account.profile.friends)) account.profile.friends = [];
    if (!Array.isArray(account.profile.friendRequests)) account.profile.friendRequests = [];
    if (!Array.isArray(targetAcc.profile.friends)) targetAcc.profile.friends = [];
    if (!Array.isArray(targetAcc.profile.friendRequests)) targetAcc.profile.friendRequests = [];

    if (account.profile.friends.some((f) => f.toLowerCase() === targetKey)) {
      res.json({ ok: true, status: 'already_friends', player: withClanFields(account.profile) });
      return;
    }

    // Mutual auto-accept if target already sent caller a friend request
    if (account.profile.friendRequests.some((r) => r.toLowerCase() === targetKey)) {
      account.profile.friendRequests = account.profile.friendRequests.filter((r) => r.toLowerCase() !== targetKey);
      if (!account.profile.friends.some((f) => f.toLowerCase() === targetKey)) {
        account.profile.friends.push(targetAcc.username);
      }
      if (!targetAcc.profile.friends.some((f) => f.toLowerCase() === account.username.toLowerCase())) {
        targetAcc.profile.friends.push(account.username);
      }
      targetAcc.profile.friendRequests = targetAcc.profile.friendRequests.filter(
        (r) => r.toLowerCase() !== account.username.toLowerCase(),
      );
      await saveStore();
      sendDirectEventToUser(targetKey, 'profile_sync', {
        player: withClanFields(targetAcc.profile),
        notice: `${account.username} accepted your friend request!`,
      });
      res.json({ ok: true, status: 'accepted', player: withClanFields(account.profile) });
      return;
    }

    if (targetAcc.profile.friendRequests.some((r) => r.toLowerCase() === account.username.toLowerCase())) {
      res.json({ ok: true, status: 'pending', player: withClanFields(account.profile) });
      return;
    }

    targetAcc.profile.friendRequests.push(account.username);
    await saveStore();

    sendDirectEventToUser(targetKey, 'friend_request', {
      from: account.username,
      player: withClanFields(targetAcc.profile),
    });

    res.json({ ok: true, status: 'sent', target: targetAcc.username, player: withClanFields(account.profile) });
  });

  app.post('/api/friends/respond', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const fromRaw = typeof req.body?.fromUsername === 'string' ? req.body.fromUsername.trim().slice(0, 24) : '';
    const accept = Boolean(req.body?.accept);
    if (!fromRaw) {
      res.status(400).json({ error: 'Specify fromUsername.' });
      return;
    }
    const fromKey = fromRaw.toLowerCase();
    if (!Array.isArray(account.profile.friends)) account.profile.friends = [];
    if (!Array.isArray(account.profile.friendRequests)) account.profile.friendRequests = [];

    account.profile.friendRequests = account.profile.friendRequests.filter((r) => r.toLowerCase() !== fromKey);
    const fromAcc = store.accounts[fromKey];
    if (accept && fromAcc) {
      if (!account.profile.friends.some((f) => f.toLowerCase() === fromKey)) {
        account.profile.friends.push(fromAcc.username);
      }
      if (!Array.isArray(fromAcc.profile.friends)) fromAcc.profile.friends = [];
      if (!fromAcc.profile.friends.some((f) => f.toLowerCase() === account.username.toLowerCase())) {
        fromAcc.profile.friends.push(account.username);
      }
      sendDirectEventToUser(fromKey, 'profile_sync', {
        player: withClanFields(fromAcc.profile),
        notice: `${account.username} added you as a friend!`,
      });
    }
    await saveStore();
    res.json({ ok: true, accepted: accept, player: withClanFields(account.profile) });
  });

  app.post('/api/friends/remove', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const targetRaw = typeof req.body?.targetUsername === 'string' ? req.body.targetUsername.trim().slice(0, 24) : '';
    const targetKey = targetRaw.toLowerCase();
    if (!targetKey) {
      res.status(400).json({ error: 'Specify targetUsername.' });
      return;
    }
    account.profile.friends = (account.profile.friends || []).filter((f) => f.toLowerCase() !== targetKey);
    const targetAcc = store.accounts[targetKey];
    if (targetAcc && Array.isArray(targetAcc.profile.friends)) {
      targetAcc.profile.friends = targetAcc.profile.friends.filter(
        (f) => f.toLowerCase() !== account.username.toLowerCase(),
      );
      sendDirectEventToUser(targetKey, 'profile_sync', {
        player: withClanFields(targetAcc.profile),
      });
    }
    await saveStore();
    res.json({ ok: true, player: withClanFields(account.profile) });
  });

  // Live P2P Player-to-Player Trading
  app.post('/api/trade/request', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in with a registered account to trade safely.' });
      return;
    }
    const targetRaw = typeof req.body?.targetUsername === 'string' ? req.body.targetUsername.trim().slice(0, 24) : '';
    const targetKey = targetRaw.toLowerCase();
    if (!targetKey || targetKey === account.username.toLowerCase()) {
      res.status(400).json({ error: 'Select another player to trade with.' });
      return;
    }
    const targetAcc = store.accounts[targetKey];
    if (!targetAcc) {
      res.status(404).json({ error: `${targetRaw} is playing as a Guest and cannot hold persistent trade items.` });
      return;
    }
    const targetOnline = findOnlineUserLocation(targetKey);
    if (!targetOnline) {
      res.status(404).json({ error: `${targetAcc.username} is offline right now.` });
      return;
    }
    if (findUserActiveTrade(account.username.toLowerCase())) {
      res.status(409).json({ error: 'Finish or cancel your current trade before starting a new one.' });
      return;
    }
    if (findUserActiveTrade(targetKey)) {
      res.status(409).json({ error: `${targetAcc.username} is busy in another trade right now.` });
      return;
    }

    const trade: TradeSessionState = {
      id: `tr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      status: 'pending',
      a: { username: account.username, items: {}, gems: 0, confirmed: false },
      b: { username: targetAcc.username, items: {}, gems: 0, confirmed: false },
      updatedAt: Date.now(),
    };
    activeTrades.set(trade.id, trade);

    sendDirectEventToUser(targetKey, 'trade_invite', {
      trade,
      from: account.username,
    });
    res.json({ ok: true, trade });
  });

  app.post('/api/trade/respond', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const tradeId = typeof req.body?.tradeId === 'string' ? req.body.tradeId : '';
    const accept = Boolean(req.body?.accept);
    const trade = activeTrades.get(tradeId);
    if (!trade || trade.status !== 'pending') {
      res.status(404).json({ error: 'Trade invite expired or was cancelled.' });
      return;
    }
    if (trade.b.username.toLowerCase() !== account.username.toLowerCase()) {
      res.status(403).json({ error: 'Only the invited player can respond.' });
      return;
    }

    if (!accept) {
      trade.status = 'cancelled';
      activeTrades.delete(tradeId);
      sendDirectEventToUser(trade.a.username.toLowerCase(), 'trade_closed', {
        tradeId,
        completed: false,
        reason: `${account.username} declined your trade request.`,
      });
      res.json({ ok: true, accepted: false });
      return;
    }

    trade.status = 'open';
    trade.updatedAt = Date.now();
    sendDirectEventToUser(trade.a.username.toLowerCase(), 'trade_state', { trade });
    sendDirectEventToUser(trade.b.username.toLowerCase(), 'trade_state', { trade });
    res.json({ ok: true, accepted: true, trade });
  });

  app.post('/api/trade/update', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const tradeId = typeof req.body?.tradeId === 'string' ? req.body.tradeId : '';
    const trade = activeTrades.get(tradeId);
    if (!trade || trade.status !== 'open') {
      res.status(404).json({ error: 'Active trade session not found.' });
      return;
    }
    const lower = account.username.toLowerCase();
    const side =
      trade.a.username.toLowerCase() === lower
        ? trade.a
        : trade.b.username.toLowerCase() === lower
        ? trade.b
        : null;
    if (!side) {
      res.status(403).json({ error: 'You are not part of this trade.' });
      return;
    }

    const rawItems =
      req.body?.items && typeof req.body.items === 'object'
        ? (req.body.items as Record<string, unknown>)
        : {};
    const nextItems: Record<string, number> = {};
    for (const [itemId, rawQty] of Object.entries(rawItems)) {
      if (itemId === 'fist' || itemId === 'wrench') continue;
      const qty = Math.floor(Number(rawQty));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const owned = Math.max(0, Math.floor(account.profile.inventory[itemId] || 0));
      if (qty > owned) {
        res.status(400).json({ error: `You only own ${owned}x ${itemId}.` });
        return;
      }
      nextItems[itemId] = qty;
    }
    if (Object.keys(nextItems).length > 8) {
      res.status(400).json({ error: 'Maximum 8 distinct item slots per trade.' });
      return;
    }

    const requestedGems = Math.max(0, Math.floor(Number(req.body?.gems) || 0));
    if (requestedGems > Math.max(0, Math.floor(account.profile.gems || 0))) {
      res.status(400).json({ error: 'Not enough Gems for that trade offer.' });
      return;
    }

    side.items = nextItems;
    side.gems = requestedGems;
    // Any offer change resets both confirmations for anti-scam protection
    trade.a.confirmed = false;
    trade.b.confirmed = false;
    trade.updatedAt = Date.now();

    sendDirectEventToUser(trade.a.username.toLowerCase(), 'trade_state', { trade });
    sendDirectEventToUser(trade.b.username.toLowerCase(), 'trade_state', { trade });
    res.json({ ok: true, trade });
  });

  app.post('/api/trade/confirm', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const tradeId = typeof req.body?.tradeId === 'string' ? req.body.tradeId : '';
    const trade = activeTrades.get(tradeId);
    if (!trade || trade.status !== 'open') {
      res.status(404).json({ error: 'Active trade session not found.' });
      return;
    }
    const lower = account.username.toLowerCase();
    const side =
      trade.a.username.toLowerCase() === lower
        ? trade.a
        : trade.b.username.toLowerCase() === lower
        ? trade.b
        : null;
    if (!side) {
      res.status(403).json({ error: 'You are not part of this trade.' });
      return;
    }

    side.confirmed = true;
    trade.updatedAt = Date.now();

    if (!(trade.a.confirmed && trade.b.confirmed)) {
      sendDirectEventToUser(trade.a.username.toLowerCase(), 'trade_state', { trade });
      sendDirectEventToUser(trade.b.username.toLowerCase(), 'trade_state', { trade });
      res.json({ ok: true, completed: false, trade });
      return;
    }

    const accA = store.accounts[trade.a.username.toLowerCase()];
    const accB = store.accounts[trade.b.username.toLowerCase()];
    if (!accA || !accB) {
      activeTrades.delete(tradeId);
      res.status(400).json({ error: 'One of the trading accounts is unavailable.' });
      return;
    }

    // Re-validate full balances atomically before transferring
    if ((accA.profile.gems || 0) < trade.a.gems || (accB.profile.gems || 0) < trade.b.gems) {
      trade.a.confirmed = false;
      trade.b.confirmed = false;
      sendDirectEventToUser(trade.a.username.toLowerCase(), 'trade_state', { trade });
      sendDirectEventToUser(trade.b.username.toLowerCase(), 'trade_state', { trade });
      res.status(400).json({ error: 'Gem balance changed before confirm; please re-confirm.' });
      return;
    }
    for (const [itemId, qty] of Object.entries(trade.a.items)) {
      if ((accA.profile.inventory[itemId] || 0) < qty) {
        trade.a.confirmed = false;
        trade.b.confirmed = false;
        res.status(400).json({ error: `${accA.username} no longer holds ${qty}x ${itemId}.` });
        return;
      }
    }
    for (const [itemId, qty] of Object.entries(trade.b.items)) {
      if ((accB.profile.inventory[itemId] || 0) < qty) {
        trade.a.confirmed = false;
        trade.b.confirmed = false;
        res.status(400).json({ error: `${accB.username} no longer holds ${qty}x ${itemId}.` });
        return;
      }
    }

    // Execute atomic swap
    accA.profile.gems = accA.profile.gems - trade.a.gems + trade.b.gems;
    accB.profile.gems = accB.profile.gems - trade.b.gems + trade.a.gems;

    for (const [itemId, qty] of Object.entries(trade.a.items)) {
      accA.profile.inventory[itemId] = Math.max(0, (accA.profile.inventory[itemId] || 0) - qty);
      if (accA.profile.inventory[itemId] === 0) delete accA.profile.inventory[itemId];
      accB.profile.inventory[itemId] = (accB.profile.inventory[itemId] || 0) + qty;
    }
    for (const [itemId, qty] of Object.entries(trade.b.items)) {
      accB.profile.inventory[itemId] = Math.max(0, (accB.profile.inventory[itemId] || 0) - qty);
      if (accB.profile.inventory[itemId] === 0) delete accB.profile.inventory[itemId];
      accA.profile.inventory[itemId] = (accA.profile.inventory[itemId] || 0) + qty;
    }

    trade.status = 'completed';
    activeTrades.delete(tradeId);
    await saveStore();

    const profileA = withClanFields(accA.profile);
    const profileB = withClanFields(accB.profile);
    sendDirectEventToUser(accA.username.toLowerCase(), 'profile_sync', {
      player: profileA,
      notice: `Trade with ${accB.username} completed!`,
    });
    sendDirectEventToUser(accB.username.toLowerCase(), 'profile_sync', {
      player: profileB,
      notice: `Trade with ${accA.username} completed!`,
    });
    sendDirectEventToUser(accA.username.toLowerCase(), 'trade_closed', {
      tradeId,
      completed: true,
      reason: `Trade with ${accB.username} completed!`,
    });
    sendDirectEventToUser(accB.username.toLowerCase(), 'trade_closed', {
      tradeId,
      completed: true,
      reason: `Trade with ${accA.username} completed!`,
    });

    res.json({
      ok: true,
      completed: true,
      player: lower === accA.username.toLowerCase() ? profileA : profileB,
    });
  });

  app.post('/api/trade/cancel', (req, res) => {
    const account = getAuthAccount(req);
    const actorName = account?.username || '';
    const tradeId = typeof req.body?.tradeId === 'string' ? req.body.tradeId : '';
    const trade = activeTrades.get(tradeId);
    if (!trade) {
      res.json({ ok: true });
      return;
    }
    const lower = actorName.toLowerCase();
    if (trade.a.username.toLowerCase() !== lower && trade.b.username.toLowerCase() !== lower) {
      res.status(403).json({ error: 'Not part of this trade.' });
      return;
    }
    trade.status = 'cancelled';
    activeTrades.delete(tradeId);
    sendDirectEventToUser(trade.a.username.toLowerCase(), 'trade_closed', {
      tradeId,
      completed: false,
      reason: `${actorName} cancelled the trade.`,
    });
    sendDirectEventToUser(trade.b.username.toLowerCase(), 'trade_closed', {
      tradeId,
      completed: false,
      reason: `${actorName} cancelled the trade.`,
    });
    res.json({ ok: true });
  });

  // Player Report Submission
  app.post('/api/report', async (req, res) => {
    const actor = resolveEffectiveActor(req, req.body?.reporterUsername);
    const targetRaw = typeof req.body?.targetUsername === 'string' ? req.body.targetUsername.trim().slice(0, 24) : '';
    const worldRaw = typeof req.body?.worldName === 'string' ? req.body.worldName : 'START';
    const worldClean = worldRaw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 60)
        : 'Rule violation';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 160) : '';

    if (!targetRaw) {
      res.status(400).json({ error: 'Specify the player to report.' });
      return;
    }
    if (targetRaw.toLowerCase() === actor.username.toLowerCase()) {
      res.status(400).json({ error: 'You cannot report yourself.' });
      return;
    }

    if (!store.reports) store.reports = [];
    const now = Date.now();
    const recentDup = store.reports.find(
      (r) =>
        r.reporter.toLowerCase() === actor.username.toLowerCase() &&
        r.target.toLowerCase() === targetRaw.toLowerCase() &&
        now - r.timestamp < 120000,
    );
    if (recentDup) {
      res.status(429).json({ error: `You already reported ${targetRaw} recently.` });
      return;
    }

    const record: PlayerReportRecord = {
      id: `rep_${now}_${crypto.randomBytes(3).toString('hex')}`,
      reporter: actor.username,
      target: targetRaw,
      world: worldClean,
      reason,
      note: note || undefined,
      timestamp: now,
    };
    store.reports.push(record);
    if (store.reports.length > 200) {
      store.reports.splice(0, store.reports.length - 200);
    }
    await saveStore();

    // Notify online Studio Mods immediately
    for (const modName of STUDIO_STAFF_ACCOUNTS) {
      sendDirectEventToUser(modName, 'chat', {
        message: {
          id: `rep_alert_${now}_${modName}`,
          sender: 'Report Alert',
          text: `${actor.username} reported ${targetRaw} in ${worldClean} (${reason}${note ? `: ${note}` : ''}).`,
          kind: 'system',
          timestamp: now,
        },
      });
    }

    res.status(201).json({ ok: true, reportId: record.id });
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
    const isSelfBuy = vend.owner.toLowerCase() === buyerName.toLowerCase();

    if (authAcc) {
      if (!isSelfBuy) {
        const buyerLocks = authAcc.profile.inventory[currency] || 0;
        if (buyerLocks < totalCost) {
          res.status(400).json({
            error: `Need ${totalCost} ${lockLabel}${totalCost === 1 ? '' : 's'}!`,
          });
          return;
        }
        authAcc.profile.inventory[currency] = buyerLocks - totalCost;
      }
      authAcc.profile.inventory[vend.itemId] = (authAcc.profile.inventory[vend.itemId] || 0) + qty;
    }

    if (!isSelfBuy) {
      if (currency === 'titanium_lock') {
        vend.earnedTitaniumLocks = (vend.earnedTitaniumLocks || 0) + totalCost;
      } else {
        vend.earnedWorldLocks = (vend.earnedWorldLocks || 0) + totalCost;
      }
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
      totalCost: isSelfBuy ? 0 : totalCost,
      player: authAcc ? withClanFields(authAcc.profile) : undefined,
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
    const actor = resolveEffectiveActor(req, req.body?.username);
    if (store.bannedWorlds?.[clean] && !actor.isMod) {
      res.status(403).json({ error: `World "${clean}" is banned (Mods only).`, worldBanned: true });
      return;
    }
    const existing = store.worlds[clean] || createInitialWorld(clean);
    store.worlds[clean] = existing;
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
      if ((currentTile === 'world_lock' || currentTile === 'titanium_lock') && !existing.invisibleLock) {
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
    const body = req.body;
    const actor = resolveEffectiveActor(req, body?.username);
    if (store.bannedWorlds?.[clean] && !actor.isMod) {
      res.status(403).json({ error: `World "${clean}" is banned (Mods only).`, worldBanned: true });
      return;
    }
    const existing = store.worlds[clean] || createInitialWorld(clean);
    const senderClientId = typeof body?.clientId === 'string' ? body.clientId : undefined;
    const settingsOnly = Boolean(body?.settingsOnly);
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
    if (body?.signs && typeof body.signs === 'object') {
      if (!existing.signs) existing.signs = {};
      for (const [k, v] of Object.entries(body.signs as Record<string, unknown>)) {
        const [kx, ky] = k.split(',').map(Number);
        if (!Number.isInteger(kx) || !Number.isInteger(ky) || kx < 0 || ky < 0 || kx >= WORLD_WIDTH || ky >= WORLD_HEIGHT) {
          continue;
        }
        if (existing.tiles[ky * WORLD_WIDTH + kx] === 'sign_block' && typeof v === 'string') {
          existing.signs[k] = v.trim().slice(0, 120);
        }
      }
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
            signs: existing.signs,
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
      if (cid && !hasActiveTransport(oldWorld, cid)) {
        scheduleDisconnectCheck(oldWorld, cid, 2200);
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
        let currentPlayers: LivePlayer[] | undefined;
        if (currentSub) {
          currentSub.isAlive = true;
          cancelDisconnectCheck(currentSub.worldName, currentSub.clientId);
          const wName = currentSub.worldName;
          if (!worldPlayers.has(wName)) {
            worldPlayers.set(wName, new Map());
          }
          const pMap = worldPlayers.get(wName)!;
          let p = pMap.get(currentSub.clientId);
          if (!p) {
            const liveClan = getPlayerClan(currentSub.username);
            const skin = store.accounts[currentSub.username.toLowerCase()]?.profile?.skinColor;
            p = {
              id: currentSub.clientId,
              username: currentSub.username,
              clanTag: liveClan ? liveClan.tag : null,
              ...(skin ? { skinColor: skin } : {}),
              x: (store.worlds[wName]?.spawnX ?? 8) * 36,
              y: ((store.worlds[wName]?.spawnY ?? 19) * 36),
              facing: 1,
              punching: false,
              wearables: { hat: null, wings: null, tool: null },
              lastSeen: Date.now(),
            };
            pMap.set(currentSub.clientId, p);
            currentPlayers = pruneAndGetPlayers(wName);
            broadcastWorldEvent(wName, 'players', { players: currentPlayers }, currentSub.clientId);
          } else {
            p.lastSeen = Date.now();
            currentPlayers = pruneAndGetPlayers(wName);
          }
        }
        sendWsPayload(ws, 'pong', { ts: Date.now(), ...(currentPlayers ? { players: currentPlayers } : {}) });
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

        const worldBan = store.bannedWorlds?.[cleanWorld];
        if (worldBan && !isModAccount(account)) {
          sendWsPayload(ws, 'force_kick', {
            kind: 'world_ban',
            world: cleanWorld,
            by: worldBan.bannedBy,
            reason: worldBan.reason,
          });
          ws.close();
          return;
        }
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

        cancelDisconnectCheck(cleanWorld, clientId);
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
        cancelDisconnectCheck(wName, currentSub.clientId);
        if (!worldPlayers.has(wName)) {
          worldPlayers.set(wName, new Map());
        }
        const pMap = worldPlayers.get(wName)!;
        const prev = pMap.get(currentSub.clientId);
        const wasMissing = !prev;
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
        if (wasMissing) {
          const allPlayers = pruneAndGetPlayers(wName);
          sendWsPayload(ws, 'players', { players: allPlayers });
          broadcastWorldEvent(wName, 'players', { players: allPlayers }, currentSub.clientId);
        } else {
          broadcastWorldEvent(wName, 'player_state', { player: liveEntry }, currentSub.clientId);
        }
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
          if (!hasActiveTransport(wName, sub.clientId)) {
            scheduleDisconnectCheck(wName, sub.clientId, 2200);
          }
          continue;
        }
        sub.isAlive = false;
        try {
          sub.ws.ping();
        } catch {
          subs.delete(sub);
          if (!hasActiveTransport(wName, sub.clientId)) {
            scheduleDisconnectCheck(wName, sub.clientId, 2200);
          }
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
  });

  const flushAndExit = () => {
    const waitPromise =
      saveDebounceTimer || storeDirtySinceLastWrite ? saveStore() : saveQueue;
    void waitPromise.catch(() => {}).finally(() => process.exit(0));
  };
  process.once('SIGINT', flushAndExit);
  process.once('SIGTERM', flushAndExit);
}

startServer().catch((err) => {
  console.error('Failed to start Breaworlds 2 server:', err);
  process.exit(1);
});
