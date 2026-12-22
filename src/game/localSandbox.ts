import { PlantedTree, PlayerProfile, WorldData, WorldSummary } from './types';

const LOCAL_WORLDS_KEY = 'breaworlds2_local_worlds_v1';
const LOCAL_ACCOUNTS_KEY = 'breaworlds2_local_accounts_v1';
const WORLD_WIDTH = 60;
const WORLD_HEIGHT = 32;

const DEFAULT_LOCAL_WORLDS = ['WINTER', 'START', 'FARM', 'TRADE', 'PARKOUR'];

export function createLocalWorld(rawName: string): WorldData {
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

  const theme: WorldData['theme'] = isWinter
    ? 'winter'
    : isSky
    ? 'sky'
    : isTrade
    ? 'cavern'
    : 'meadow';

  const surfaceY = 20;
  const spawnX = 8;
  const spawnY = surfaceY - 1;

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

  tiles[spawnY * WORLD_WIDTH + spawnX] = 'white_door';
  tiles[(spawnY + 1) * WORLD_WIDTH + spawnX] = 'bedrock';

  if (isParkour) {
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
    for (let x = 14; x <= 26; x++) {
      tiles[(surfaceY - 5) * WORLD_WIDTH + x] = 'wood_block';
    }
    for (let y = surfaceY - 4; y < surfaceY; y++) {
      bgTiles[y * WORLD_WIDTH + 14] = 'wood_bg';
      bgTiles[y * WORLD_WIDTH + 26] = 'wood_bg';
    }
    tiles[(surfaceY - 1) * WORLD_WIDTH + 20] = 'gold_block';
  } else {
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
    owner: null,
    worldLockPos: null,
    worldLockId: null,
    worldAccess: [],
    smallLocks: [],
    vendingMachines: {},
    signs: {},
    spawnX,
    spawnY,
    theme,
    updatedAt: new Date().toISOString(),
  };
}

function readLocalWorldMap(): Record<string, WorldData> {
  try {
    const raw = localStorage.getItem(LOCAL_WORLDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, WorldData>;
      }
    }
  } catch {
    // ignore storage parse failure
  }
  const initial: Record<string, WorldData> = {};
  for (const name of DEFAULT_LOCAL_WORLDS) {
    initial[name] = createLocalWorld(name);
  }
  return initial;
}

function writeLocalWorldMap(map: Record<string, WorldData>): void {
  try {
    localStorage.setItem(LOCAL_WORLDS_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function getOrCreateLocalWorld(rawName: string): WorldData {
  const clean = rawName.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18) || 'START';
  const map = readLocalWorldMap();
  if (!map[clean]) {
    map[clean] = createLocalWorld(clean);
    writeLocalWorldMap(map);
  }
  return map[clean];
}

export function saveLocalWorld(world: WorldData): void {
  const map = readLocalWorldMap();
  map[world.name] = { ...world, updatedAt: new Date().toISOString() };
  writeLocalWorldMap(map);
}

export function listLocalWorlds(): WorldSummary[] {
  const map = readLocalWorldMap();
  return Object.values(map).map((w) => ({
    name: w.name,
    theme: w.theme,
    owner: w.owner,
    locked: Boolean(w.worldLockPos),
    onlineCount: 1,
    updatedAt: w.updatedAt,
  }));
}

interface StoredLocalAccount {
  username: string;
  email: string;
  password: string;
  profile: PlayerProfile;
}

const RESERVED_STUDIO_NAMES = new Set(['mailbox', 'bitdawn', 'dan']);

function readLocalAccounts(): Record<string, StoredLocalAccount> {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, StoredLocalAccount>;
      }
    }
  } catch {
    // ignore storage parse failure
  }
  return {};
}

function writeLocalAccounts(accounts: Record<string, StoredLocalAccount>): void {
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore quota errors
  }
}

function createLocalStarterProfile(username: string, email: string): PlayerProfile {
  return {
    username,
    email,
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
    wearables: { hat: null, wings: null, tool: null },
    discoveredSplices: [],
    createdAt: new Date().toISOString(),
  };
}

function makeRandomToken(): string {
  const bytes = new Uint8Array(5);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `BW-${hex}`;
}

export function registerLocalAccount(
  rawUsername: string,
  rawEmail: string,
  skinColor?: string,
):
  | { ok: true; username: string; generatedPassword: string; accessToken: string; player: PlayerProfile; message: string }
  | { ok: false; error: string } {
  const username = rawUsername.trim();
  const email = rawEmail.trim().toLowerCase();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    return { ok: false, error: 'Name must be 3-20 characters (letters, numbers, underscore).' };
  }
  if (!email || !email.includes('@')) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  const key = username.toLowerCase();
  if (RESERVED_STUDIO_NAMES.has(key)) {
    return {
      ok: false,
      error: 'Studio accounts require the online server to be connected.',
    };
  }
  const accounts = readLocalAccounts();
  if (accounts[key]) {
    return { ok: false, error: 'That local account name already exists on this device. Try Login!' };
  }
  const password = makeRandomToken();
  const profile = createLocalStarterProfile(username, email);
  if (skinColor && /^#[0-9a-f]{6}$/i.test(skinColor.trim())) {
    profile.skinColor = skinColor.trim().toLowerCase();
  }
  accounts[key] = { username, email, password, profile };
  writeLocalAccounts(accounts);
  return {
    ok: true,
    username,
    generatedPassword: password,
    accessToken: `local_${key}_${Date.now()}`,
    player: profile,
    message: `Local sandbox account "${username}" created! Save your password token: ${password}`,
  };
}

export function loginLocalAccount(
  rawUsername: string,
  password: string,
):
  | { ok: true; username: string; accessToken: string; player: PlayerProfile }
  | { ok: false; error: string } {
  const username = rawUsername.trim();
  if (!username || !password) {
    return { ok: false, error: 'Enter both your player name and password.' };
  }
  const key = username.toLowerCase();
  if (RESERVED_STUDIO_NAMES.has(key)) {
    return {
      ok: false,
      error: 'Studio accounts require the online server to be connected.',
    };
  }
  const accounts = readLocalAccounts();
  const acc = accounts[key];
  if (!acc) {
    return {
      ok: false,
      error: 'Online server is unreachable and no local account exists for that name yet. Use Register first!',
    };
  }
  if (acc.password !== password) {
    return { ok: false, error: 'Incorrect password for this local account.' };
  }
  return {
    ok: true,
    username: acc.username,
    accessToken: `local_${key}_${Date.now()}`,
    player: acc.profile,
  };
}

export function recoverLocalAccount(rawEmail: string): { ok: true; message: string } | { ok: false; error: string } {
  const email = rawEmail.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return { ok: false, error: 'Please provide a valid registered email address.' };
  }
  const accounts = readLocalAccounts();
  const match = Object.values(accounts).find((a) => a.email === email);
  if (!match) {
    return { ok: true, message: 'If a local account matches that email on this device, recovery details were prepared.' };
  }
  const newPassword = makeRandomToken();
  match.password = newPassword;
  accounts[match.username.toLowerCase()] = match;
  writeLocalAccounts(accounts);
  return {
    ok: true,
    message: `Local password reset for ${match.username}! New password token: ${newPassword}`,
  };
}

export function syncLocalAccountProfile(profile: PlayerProfile): void {
  const key = profile.username.toLowerCase();
  const accounts = readLocalAccounts();
  if (!accounts[key]) return;
  accounts[key].profile = profile;
  writeLocalAccounts(accounts);
}

