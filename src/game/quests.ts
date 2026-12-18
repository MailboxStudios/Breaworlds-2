export type QuestTaskKind =
  | 'break_blocks'
  | 'place_blocks'
  | 'plant_seeds'
  | 'harvest_trees'
  | 'splice_seeds'
  | 'collect_gems'
  | 'visit_worlds';

export interface QuestRewardItem {
  itemId: string;
  qty: number;
}

export interface DailyQuestDefinition {
  id: string;
  kind: QuestTaskKind;
  title: string;
  description: string;
  target: number;
  rewardGems: number;
  rewardItems: QuestRewardItem[];
}

export interface DailyLoginReward {
  day: number;
  label: string;
  rewardGems: number;
  rewardItems: QuestRewardItem[];
}

export interface PlayerDailyState {
  dateKey: string;
  progress: Partial<Record<QuestTaskKind, number>>;
  visitedWorlds: string[];
  claimedQuestIds: string[];
  allBonusClaimed: boolean;
  loginStreak: number;
  lastLoginClaimDate: string | null;
}

export const ALL_QUESTS_BONUS_REWARD = {
  title: 'Daily Master Chest',
  description: 'Complete and claim all 4 daily quests in a single day!',
  rewardGems: 300,
  rewardItems: [
    { itemId: 'world_lock', qty: 1 },
    { itemId: 'gem_seed', qty: 2 },
  ] as QuestRewardItem[],
};

export const DAILY_LOGIN_REWARDS: DailyLoginReward[] = [
  {
    day: 1,
    label: 'Day 1 Welcome Gift',
    rewardGems: 75,
    rewardItems: [{ itemId: 'dirt_seed', qty: 4 }],
  },
  {
    day: 2,
    label: 'Day 2 Frost Pack',
    rewardGems: 100,
    rewardItems: [{ itemId: 'snow_seed', qty: 4 }],
  },
  {
    day: 3,
    label: 'Day 3 Builder Lock',
    rewardGems: 150,
    rewardItems: [{ itemId: 'small_lock', qty: 1 }],
  },
  {
    day: 4,
    label: 'Day 4 Glacier Seeds',
    rewardGems: 200,
    rewardItems: [{ itemId: 'ice_seed', qty: 4 }],
  },
  {
    day: 5,
    label: 'Day 5 Architect Vault',
    rewardGems: 250,
    rewardItems: [{ itemId: 'medium_lock', qty: 1 }],
  },
  {
    day: 6,
    label: 'Day 6 Neon Fortune',
    rewardGems: 350,
    rewardItems: [
      { itemId: 'neon_block', qty: 4 },
      { itemId: 'gold_seed', qty: 2 },
    ],
  },
  {
    day: 7,
    label: 'Day 7 Mega Jackpot',
    rewardGems: 600,
    rewardItems: [
      { itemId: 'world_lock', qty: 1 },
      { itemId: 'diamond_seed', qty: 2 },
    ],
  },
];

const QUEST_POOL: DailyQuestDefinition[] = [
  {
    id: 'q_break_blocks',
    kind: 'break_blocks',
    title: 'Block Breaker',
    description: 'Punch and break 20 blocks in any world.',
    target: 20,
    rewardGems: 90,
    rewardItems: [{ itemId: 'rock_seed', qty: 3 }],
  },
  {
    id: 'q_place_blocks',
    kind: 'place_blocks',
    title: 'Master Builder',
    description: 'Place 20 blocks, locks, or decorations.',
    target: 20,
    rewardGems: 90,
    rewardItems: [{ itemId: 'small_lock', qty: 1 }],
  },
  {
    id: 'q_plant_seeds',
    kind: 'plant_seeds',
    title: 'Tree Planter',
    description: 'Plant 6 tree seeds onto solid blocks.',
    target: 6,
    rewardGems: 100,
    rewardItems: [{ itemId: 'timber_seed', qty: 3 }],
  },
  {
    id: 'q_harvest_trees',
    kind: 'harvest_trees',
    title: 'Golden Harvest',
    description: 'Harvest 5 fully grown trees.',
    target: 5,
    rewardGems: 125,
    rewardItems: [{ itemId: 'gem_seed', qty: 2 }],
  },
  {
    id: 'q_splice_seeds',
    kind: 'splice_seeds',
    title: 'Mad Splicer',
    description: 'Splice 2 seed combinations together.',
    target: 2,
    rewardGems: 150,
    rewardItems: [{ itemId: 'gold_seed', qty: 2 }],
  },
  {
    id: 'q_collect_gems',
    kind: 'collect_gems',
    title: 'Gem Hunter',
    description: 'Collect 35 Gems from blocks and trees.',
    target: 35,
    rewardGems: 110,
    rewardItems: [{ itemId: 'medium_lock', qty: 1 }],
  },
  {
    id: 'q_visit_worlds',
    kind: 'visit_worlds',
    title: 'World Explorer',
    description: 'Visit 3 different worlds today.',
    target: 3,
    rewardGems: 85,
    rewardItems: [{ itemId: 'ice_seed', qty: 4 }],
  },
];

export function getUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function getPreviousUtcDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function generateDailyQuestsForDate(dateKey: string): DailyQuestDefinition[] {
  let seed = 0;
  for (let i = 0; i < dateKey.length; i++) {
    seed = (seed * 33 + dateKey.charCodeAt(i)) >>> 0;
  }
  const indices = QUEST_POOL.map((_, idx) => idx);
  for (let i = indices.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }
  return indices.slice(0, 4).map((idx) => QUEST_POOL[idx]);
}

export function normalizePlayerDailyState(
  raw: PlayerDailyState | undefined | null,
  todayKey = getUtcDateKey(),
): PlayerDailyState {
  const baseStreak =
    typeof raw?.loginStreak === 'number' && Number.isFinite(raw.loginStreak)
      ? Math.max(0, Math.min(7, Math.floor(raw.loginStreak)))
      : 0;
  const lastClaim = typeof raw?.lastLoginClaimDate === 'string' ? raw.lastLoginClaimDate : null;

  if (!raw || raw.dateKey !== todayKey) {
    return {
      dateKey: todayKey,
      progress: {},
      visitedWorlds: [],
      claimedQuestIds: [],
      allBonusClaimed: false,
      loginStreak: baseStreak,
      lastLoginClaimDate: lastClaim,
    };
  }

  return {
    dateKey: todayKey,
    progress: { ...(raw.progress || {}) },
    visitedWorlds: Array.isArray(raw.visitedWorlds) ? [...raw.visitedWorlds] : [],
    claimedQuestIds: Array.isArray(raw.claimedQuestIds) ? [...raw.claimedQuestIds] : [],
    allBonusClaimed: Boolean(raw.allBonusClaimed),
    loginStreak: baseStreak,
    lastLoginClaimDate: lastClaim,
  };
}

export function getNextLoginDayNumber(state: PlayerDailyState, todayKey = getUtcDateKey()): number {
  if (state.lastLoginClaimDate === todayKey) {
    return Math.max(1, Math.min(7, state.loginStreak || 1));
  }
  const yesterday = getPreviousUtcDateKey(todayKey);
  if (state.lastLoginClaimDate === yesterday && state.loginStreak > 0) {
    return (state.loginStreak % 7) + 1;
  }
  return 1;
}

export function hasClaimableDailyRewards(
  raw: PlayerDailyState | undefined | null,
  todayKey = getUtcDateKey(),
): boolean {
  const state = normalizePlayerDailyState(raw, todayKey);
  if (state.lastLoginClaimDate !== todayKey) return true;
  const quests = generateDailyQuestsForDate(todayKey);
  for (const q of quests) {
    const val =
      q.kind === 'visit_worlds'
        ? Math.max(state.progress.visit_worlds || 0, state.visitedWorlds.length)
        : state.progress[q.kind] || 0;
    if (val >= q.target && !state.claimedQuestIds.includes(q.id)) {
      return true;
    }
  }
  if (
    !state.allBonusClaimed &&
    quests.every((q) => {
      const val =
        q.kind === 'visit_worlds'
          ? Math.max(state.progress.visit_worlds || 0, state.visitedWorlds.length)
          : state.progress[q.kind] || 0;
      return val >= q.target && state.claimedQuestIds.includes(q.id);
    })
  ) {
    return true;
  }
  return false;
}
