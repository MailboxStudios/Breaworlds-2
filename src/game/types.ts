import type { PlayerDailyState } from './quests';

export type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface PlantedTree {
  x: number;
  y: number;
  seedId: string;
  plantedAt: number;
  growDurationMs: number;
}

export interface WorldDropItem {
  id: string;
  itemId: string;
  count: number;
  x: number;
  y: number;
  droppedBy: string;
  droppedAt: number;
}

export interface AreaLockEntry {
  x: number;
  y: number;
  owner: string;
  access?: string[];
  clanAccess?: string[];
  lockId?: string;
  radius?: number;
}

export type ClanRole = 'leader' | 'officer' | 'member';

export interface ClanMember {
  username: string;
  role: ClanRole;
  joinedAt: string;
}

export interface ClanData {
  id: string;
  tag: string;
  name: string;
  leader: string;
  description: string;
  members: ClanMember[];
  createdAt: string;
  updatedAt: string;
}

export interface ClanSummary {
  id: string;
  tag: string;
  name: string;
  leader: string;
  memberCount: number;
  description: string;
}

export type VendingCurrency = 'world_lock' | 'titanium_lock';

export interface VendingMachineData {
  owner: string;
  itemId: string | null;
  stock: number;
  currency?: VendingCurrency;
  priceLocks?: number;
  earnedWorldLocks?: number;
  earnedTitaniumLocks?: number;
  /** Legacy fallback if an older machine record exists */
  priceGems?: number;
}

export interface WorldData {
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
  smallLocks: AreaLockEntry[];
  droppedItems?: WorldDropItem[];
  vendingMachines?: Record<string, VendingMachineData>;
  signs?: Record<string, string>;
  spawnX: number;
  spawnY: number;
  theme: 'winter' | 'meadow' | 'cavern' | 'sky';
  updatedAt: string;
}

export function isStudioFounder(username?: string | null): boolean {
  if (!username) return false;
  const low = username.toLowerCase();
  return low === 'mailbox' || low === 'bitdawn';
}

export function isCreatorMod(username?: string | null): boolean {
  if (!username) return false;
  const low = username.toLowerCase();
  return low === 'mailbox' || low === 'bitdawn' || low === 'dan';
}

export interface WorldSummary {
  name: string;
  theme: 'winter' | 'meadow' | 'cavern' | 'sky';
  owner: string | null;
  locked: boolean;
  banned?: boolean;
  onlineCount?: number;
  updatedAt: string;
}

export interface RemotePlayerState {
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

export interface WorldDeltaPayload {
  worldName: string;
  action: 'set_tile' | 'break_tile' | 'plant_tree' | 'splice_tree' | 'harvest_tree' | 'settings';
  tx?: number;
  ty?: number;
  tileId?: string;
  tree?: PlantedTree | null;
  removeTreeAt?: { x: number; y: number };
  owner?: string | null;
  worldLockPos?: { x: number; y: number } | null;
  worldLockId?: string | null;
  worldAccess?: string[];
  worldClanAccess?: string[];
  smallLocks?: AreaLockEntry[];
  vendingMachines?: Record<string, VendingMachineData>;
  signs?: Record<string, string>;
  theme?: WorldData['theme'];
  updatedAt: string;
}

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

export interface TradeOfferState {
  username: string;
  items: Record<string, number>;
  gems: number;
  confirmed: boolean;
}

export interface TradeSessionState {
  id: string;
  status: 'pending' | 'open' | 'completed' | 'cancelled';
  a: TradeOfferState;
  b: TradeOfferState;
  updatedAt: number;
}

export interface PlayerReportRecord {
  id: string;
  reporter: string;
  target: string;
  world: string;
  reason: string;
  note?: string;
  timestamp: number;
}

export type ChatMessageKind = 'chat' | 'system' | 'whisper' | 'emote' | 'sb' | 'clan';

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  kind: ChatMessageKind;
  world?: string;
  target?: string;
  clanTag?: string;
  timestamp: number;
}

export interface OverheadBubble {
  text: string;
  kind: ChatMessageKind;
  until: number;
}

export type WrenchTarget =
  | {
      kind: 'player';
      username: string;
      clanTag?: string | null;
      skinColor?: string;
      isSelf: boolean;
      wearables: { hat: string | null; wings: string | null; tool: string | null };
    }
  | {
      kind: 'world_lock';
      tx: number;
      ty: number;
      lockId: string;
      owner: string | null;
      access: string[];
      clanAccess?: string[];
    }
  | {
      kind: 'small_lock';
      tx: number;
      ty: number;
      lockId: string;
      radius: number;
      owner: string;
      access: string[];
      clanAccess?: string[];
    }
  | {
      kind: 'vending';
      tx: number;
      ty: number;
      tileId: string;
      owner: string;
    }
  | {
      kind: 'sign';
      tx: number;
      ty: number;
      text: string;
    }
  | {
      kind: 'tree';
      tx: number;
      ty: number;
      seedId: string;
      plantedAt: number;
      growDurationMs: number;
    }
  | {
      kind: 'tile';
      tx: number;
      ty: number;
      tileId: string;
    };
