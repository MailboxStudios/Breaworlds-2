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

export interface WorldData {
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

export interface WorldSummary {
  name: string;
  theme: 'winter' | 'meadow' | 'cavern' | 'sky';
  owner: string | null;
  locked: boolean;
  onlineCount?: number;
  updatedAt: string;
}

export interface RemotePlayerState {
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

export type ChatMessageKind = 'chat' | 'system' | 'whisper' | 'emote' | 'sb';

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  kind: ChatMessageKind;
  world?: string;
  target?: string;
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
      isSelf: boolean;
      wearables: { hat: string | null; wings: string | null; tool: string | null };
    }
  | {
      kind: 'world_lock';
      tx: number;
      ty: number;
      owner: string | null;
      access: string[];
    }
  | {
      kind: 'small_lock';
      tx: number;
      ty: number;
      owner: string;
      access: string[];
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
