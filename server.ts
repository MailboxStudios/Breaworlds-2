import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'breaworlds_store.json');

export interface PlayerProfile {
  username: string;
  email: string;
  gems: number;
  inventory: Record<string, number>;
  wearables: {
    hat: string | null;
    wings: string | null;
    tool: string | null;
  };
  discoveredSplices: string[];
  createdAt: string;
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
const STUDIO_GEM_BONUS_AMOUNT = 100000;
const STARTER_GEMS = 200;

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

interface StoredWorld {
  name: string;
  width: number;
  height: number;
  tiles: string[];
  bgTiles: string[];
  trees: PlantedTree[];
  owner: string | null;
  worldLockPos: { x: number; y: number } | null;
  worldAccess?: string[];
  smallLocks: Array<{ x: number; y: number; owner: string; access?: string[] }>;
  droppedItems?: WorldDropItem[];
  spawnX: number;
  spawnY: number;
  theme: 'winter' | 'meadow' | 'cavern' | 'sky';
  updatedAt: string;
}

interface StoreData {
  accounts: Record<string, StoredAccount>;
  sessions: Record<string, string>;
  worlds: Record<string, StoredWorld>;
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

  const isWinter = name === 'WINTER' || name === 'START' || name.includes('SNOW') || name.includes('ICE');
  const isParkour = name === 'PARKOUR';
  const isFarm = name === 'FARM';
  const isTrade = name === 'TRADE';

  const theme: StoredWorld['theme'] = isWinter
    ? 'winter'
    : isParkour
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

  return {
    name,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    tiles,
    bgTiles,
    trees,
    owner: name === 'START' || name === 'TRADE' ? 'Bitdawn' : null,
    worldLockPos:
      name === 'START' || name === 'TRADE'
        ? { x: spawnX + 2, y: surfaceY - 1 }
        : null,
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
    };
  } catch {
    store = {
      accounts: {},
      sessions: {},
      worlds: {},
    };
  }

  const starterNames = ['START', 'WINTER', 'FARM', 'TRADE', 'PARKOUR'];
  let dirty = false;
  for (const w of starterNames) {
    if (!store.worlds[w]) {
      store.worlds[w] = createInitialWorld(w);
      dirty = true;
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
      if (!acc.studioGemBonusApplied) {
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
function saveStore(): Promise<void> {
  saveQueue = saveQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(STORE_PATH, JSON.stringify(store), 'utf8');
  });
  return saveQueue;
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

async function startServer() {
  await loadStore();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'online',
      service: 'Breaworlds 2 Account & World Service',
      version: '1.0.0 Beta',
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

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = passwordRaw.length >= 4 ? hashPassword(passwordRaw, salt) : null;

    const profile: PlayerProfile = {
      username: usernameRaw,
      email: emailRaw,
      gems: STARTER_GEMS,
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
      message: `Account "${usernameRaw}" created! Ready to enter Breaworlds 2.`,
      username: usernameRaw,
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
      // First-time password binding if registered from email-only portal flow
      account.passwordHash = hashPassword(passwordRaw, account.salt);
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
      player: account.profile,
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
      // Allow immediate password reset on next login for regular accounts
      found.passwordHash = null;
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
    res.json({ player: account.profile });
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
    await saveStore();
    res.json({ player: account.profile });
  });

  interface LivePlayer {
    id: string;
    username: string;
    x: number;
    y: number;
    facing: 1 | -1;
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
    kind: 'chat' | 'system' | 'whisper' | 'emote' | 'sb';
    world?: string;
    target?: string;
    timestamp: number;
  }

  interface StreamSubscriber {
    clientId: string;
    username: string;
    worldName: string;
    res: express.Response;
  }

  const worldSubscribers = new Map<string, Set<StreamSubscriber>>();
  const worldPlayers = new Map<string, Map<string, LivePlayer>>();
  const worldChats = new Map<string, ChatEntry[]>();

  const pruneAndGetPlayers = (worldName: string): LivePlayer[] => {
    const map = worldPlayers.get(worldName);
    if (!map) return [];
    const cutoff = Date.now() - 12000;
    for (const [id, p] of map.entries()) {
      if (p.lastSeen < cutoff) map.delete(id);
    }
    return Array.from(map.values());
  };

  const broadcastWorldEvent = (
    worldName: string,
    eventName: string,
    payload: unknown,
    excludeClientId?: string,
  ) => {
    const subs = worldSubscribers.get(worldName);
    if (!subs || subs.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const sub of subs) {
      if (excludeClientId && sub.clientId === excludeClientId) continue;
      try {
        sub.res.write(frame);
      } catch {
        subs.delete(sub);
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

  app.get('/api/worlds', (_req, res) => {
    const list = Object.values(store.worlds).map((w) => ({
      name: w.name,
      theme: w.theme,
      owner: w.owner,
      locked: Boolean(w.worldLockPos),
      onlineCount: pruneAndGetPlayers(w.name).length,
      updatedAt: w.updatedAt,
    }));
    res.json({ worlds: list });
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

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    if (!worldSubscribers.has(clean)) {
      worldSubscribers.set(clean, new Set());
    }
    const sub: StreamSubscriber = { clientId, username, worldName: clean, res };
    worldSubscribers.get(clean)!.add(sub);

    res.write(`event: players\ndata: ${JSON.stringify({ players: pruneAndGetPlayers(clean) })}\n\n`);
    const history = worldChats.get(clean) || [];
    if (history.length > 0) {
      res.write(`event: chat_history\ndata: ${JSON.stringify({ messages: history.slice(-20) })}\n\n`);
    }

    const keepAlive = setInterval(() => {
      try {
        res.write(':ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      worldSubscribers.get(clean)?.delete(sub);
      if (clientId && worldPlayers.get(clean)?.delete(clientId)) {
        broadcastWorldEvent(clean, 'players', { players: pruneAndGetPlayers(clean) });
      }
    });
  });

  app.post('/api/worlds/:name/presence', (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.slice(0, 24) : 'Player';
    const x = typeof req.body?.x === 'number' && Number.isFinite(req.body.x) ? req.body.x : 0;
    const y = typeof req.body?.y === 'number' && Number.isFinite(req.body.y) ? req.body.y : 0;
    const facing: 1 | -1 = req.body?.facing === -1 ? -1 : 1;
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

    if (!worldPlayers.has(clean)) {
      worldPlayers.set(clean, new Map());
    }
    worldPlayers.get(clean)!.set(clientId, {
      id: clientId,
      username,
      x,
      y,
      facing,
      wearables,
      lastSeen: Date.now(),
    });

    broadcastWorldEvent(clean, 'players', { players: pruneAndGetPlayers(clean) }, clientId);
    res.json({ ok: true });
  });

  app.post('/api/worlds/:name/chat', (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 24) : 'Player';
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 220) : '';
    const kind = req.body?.kind === 'emote' || req.body?.kind === 'whisper' || req.body?.kind === 'sb'
      ? req.body.kind
      : 'chat';
    const targetName = typeof req.body?.target === 'string' ? req.body.target.trim().slice(0, 24) : '';

    if (!text) {
      res.status(400).json({ error: 'Empty message' });
      return;
    }

    const now = Date.now();
    const id = `msg_${now}_${crypto.randomBytes(4).toString('hex')}`;

    if (kind === 'whisper' && targetName) {
      const targetLower = targetName.toLowerCase();
      const delivered: StreamSubscriber[] = [];
      for (const subs of worldSubscribers.values()) {
        for (const sub of subs) {
          if (sub.username.toLowerCase() === targetLower) {
            delivered.push(sub);
          }
        }
      }
      if (delivered.length === 0) {
        res.status(404).json({ error: `Player "${targetName}" is not online right now.` });
        return;
      }
      const entry: ChatEntry = {
        id,
        sender: username,
        target: delivered[0].username,
        text,
        kind: 'whisper',
        world: clean,
        timestamp: now,
      };
      const frame = `event: whisper\ndata: ${JSON.stringify({ message: entry })}\n\n`;
      for (const sub of delivered) {
        try {
          sub.res.write(frame);
        } catch {
          // ignore closed socket
        }
      }
      // Also echo back to sender if not already delivered (self-whisper handled cleanly)
      if (username.toLowerCase() !== targetLower) {
        const senderSubs = worldSubscribers.get(clean);
        if (senderSubs) {
          for (const sub of senderSubs) {
            if (sub.clientId === clientId) {
              try {
                sub.res.write(frame);
              } catch {
                // ignore
              }
            }
          }
        }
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

  app.put('/api/worlds/:name', async (req, res) => {
    const raw = req.params.name || 'START';
    const clean = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
    const existing = store.worlds[clean] || createInitialWorld(clean);
    const body = req.body;
    const senderClientId = typeof body?.clientId === 'string' ? body.clientId : undefined;

    if (Array.isArray(body?.tiles) && body.tiles.length === WORLD_WIDTH * WORLD_HEIGHT) {
      existing.tiles = body.tiles;
    }
    if (Array.isArray(body?.bgTiles) && body.bgTiles.length === WORLD_WIDTH * WORLD_HEIGHT) {
      existing.bgTiles = body.bgTiles;
    }
    if (Array.isArray(body?.trees)) {
      existing.trees = body.trees;
    }
    if (body?.owner !== undefined) {
      existing.owner = body.owner;
    }
    if (body?.worldLockPos !== undefined) {
      existing.worldLockPos = body.worldLockPos;
    }
    if (Array.isArray(body?.worldAccess)) {
      existing.worldAccess = body.worldAccess.filter((n: unknown) => typeof n === 'string').slice(0, 24);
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
    await saveStore();
    broadcastWorldEvent(clean, 'world_update', { world: existing }, senderClientId);
    res.json({ world: existing });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Breaworlds 2 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Breaworlds 2 server:', err);
  process.exit(1);
});
