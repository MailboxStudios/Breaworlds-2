export type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface PlantedTree {
  x: number;
  y: number;
  seedId: string;
  plantedAt: number;
  growDurationMs: number;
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
  smallLocks: Array<{ x: number; y: number; owner: string }>;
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
