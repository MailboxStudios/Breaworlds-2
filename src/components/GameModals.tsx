import React, { useEffect, useRef, useState } from 'react';
import { ITEMS, SHOP_PRODUCTS, SPLICING_RECIPES, ShopCategory } from '../game/items';
import {
  ALL_QUESTS_BONUS_REWARD,
  DAILY_LOGIN_REWARDS,
  generateDailyQuestsForDate,
  getNextLoginDayNumber,
  getUtcDateKey,
  normalizePlayerDailyState,
} from '../game/quests';
import {
  ChatMessage,
  ClanData,
  ClanSummary,
  isCreatorMod,
  isStudioFounder,
  PlayerProfile,
  TradeSessionState,
  VendingCurrency,
  WorldData,
  WorldSummary,
  WrenchTarget,
} from '../game/types';
import { CharacterPreview } from './CharacterPreview';
import { ItemIcon } from './ItemIcon';
import worldLockImg from '../assets/images/breaworlds_world_lock_1796833436392.jpg';

interface WorldModalProps {
  currentWorld: string;
  worlds: WorldSummary[];
  onSelectWorld: (name: string) => void;
  onClose: () => void;
}

export const WorldModal: React.FC<WorldModalProps> = ({
  currentWorld,
  worlds,
  onSelectWorld,
  onClose,
}) => {
  const [customName, setCustomName] = useState('');
  const [worldFilter, setWorldFilter] = useState<'all' | 'online' | 'banned'>('all');

  const queryClean = customName.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
  const hasBannedWorlds = worlds.some((w) => w.banned);
  const filteredWorlds = worlds.filter((w) => {
    if (worldFilter === 'online' && (w.onlineCount || 0) <= 0) return false;
    if (worldFilter === 'banned' && !w.banned) return false;
    if (queryClean && !w.name.includes(queryClean) && !(w.owner || '').toUpperCase().includes(queryClean)) {
      return false;
    }
    return true;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customName.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 18);
    if (!cleaned) return;
    onSelectWorld(cleaned);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold text-white">World Portal</h2>
          <button
            type="button"
            onClick={onClose}
            className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            placeholder="Filter or type any world name (e.g. TRADE, MYWORLD)"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            maxLength={18}
            className="game-input flex-1 h-11 px-3 text-base font-semibold rounded-[3px] uppercase"
          />
          <button
            type="submit"
            className="px-5 h-11 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white cursor-pointer whitespace-nowrap"
          >
            Enter World
          </button>
        </form>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs text-slate-300 font-sans tabular-nums">
              Worlds ({filteredWorlds.length})
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setWorldFilter('all')}
                className={`px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer whitespace-nowrap ${
                  worldFilter === 'all'
                    ? 'bg-[#2d3e52] border border-[#f3e6b3] text-[#f3e6b3]'
                    : 'game-btn'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setWorldFilter('online')}
                className={`px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer whitespace-nowrap ${
                  worldFilter === 'online'
                    ? 'bg-[#2d3e52] border border-[#f3e6b3] text-[#f3e6b3]'
                    : 'game-btn'
                }`}
              >
                Active Players
              </button>
              {hasBannedWorlds && (
                <button
                  type="button"
                  onClick={() => setWorldFilter('banned')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer whitespace-nowrap ${
                    worldFilter === 'banned'
                      ? 'bg-rose-900/90 border border-rose-400 text-rose-100'
                      : 'game-btn'
                  }`}
                >
                  Banned
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
            {filteredWorlds.length === 0 ? (
              <div className="col-span-full p-4 bg-[#14151a] border border-[#282a34] rounded-[3px] text-center text-xs text-slate-300 font-sans">
                {queryClean
                  ? `No listed worlds match "${queryClean}" — click Enter World to create or visit "${queryClean}"!`
                  : 'No worlds match this filter.'}
              </div>
            ) : (
              filteredWorlds.map((w) => {
                const active = w.name === currentWorld;
                return (
                  <button
                    key={w.name}
                    type="button"
                    onClick={() => onSelectWorld(w.name)}
                    className={`flex items-center justify-between p-3 rounded-[3px] border text-left cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#2d3e52] border-[#6b7285]'
                        : 'bg-[#14151a] border-[#282a34] hover:border-[#4f6b8c]'
                    }`}
                  >
                    <div>
                      <div className="text-base font-bold text-white flex items-center gap-1.5">
                        <span>{w.name}</span>
                        {w.banned && (
                          <span
                            title="Banned world — only Studio Mods can enter"
                            className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-[2px] bg-rose-950 border border-rose-500/70 text-rose-200"
                          >
                            BANNED · MODS ONLY
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-300 font-sans tabular-nums">
                        {w.theme} · {w.owner ? `Locked by ${w.owner}` : 'Open to claim'} · {w.onlineCount || 0} online
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#f3e6b3] whitespace-nowrap">
                      {active ? 'Here' : w.banned ? 'Mod Visit' : 'Visit'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface ShopModalProps {
  player: PlayerProfile;
  onBuyProduct: (productId: string) => void;
  onToggleWearable: (slot: 'hat' | 'wings' | 'tool', itemId: string) => void;
  onClose: () => void;
}

const SHOP_TABS: Array<{ id: ShopCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'locks', label: 'Locks & Vending' },
  { id: 'wings', label: 'Wings & Jetpacks' },
  { id: 'gear', label: 'Hats & Tools' },
  { id: 'packs', label: 'Packs' },
];

export const ShopModal: React.FC<ShopModalProps> = ({
  player,
  onBuyProduct,
  onToggleWearable,
  onClose,
}) => {
  const [category, setCategory] = useState<ShopCategory>('all');
  const [shopSearch, setShopSearch] = useState('');
  const q = shopSearch.trim().toLowerCase();
  const visibleProducts = SHOP_PRODUCTS.filter((p) => {
    if (category !== 'all' && p.category !== category) return false;
    if (q && !p.name.toLowerCase().includes(q) && !p.description.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-white">Bitdawn Shop</h2>
            <p className="text-sm text-emerald-300 font-semibold tabular-nums">
              Balance: {player.gems.toLocaleString()} Gems
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {SHOP_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCategory(t.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-[3px] cursor-pointer whitespace-nowrap ${
                  category === t.id
                    ? 'bg-[#2d3e52] border-2 border-[#f3e6b3] text-[#f3e6b3]'
                    : 'game-btn'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={shopSearch}
            onChange={(e) => setShopSearch(e.target.value)}
            placeholder="Search shop..."
            className="game-input h-8 px-2.5 text-xs rounded-[3px] sm:w-44"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[56vh] overflow-y-auto pr-1">
          {visibleProducts.map((prod) => {
            const ownedWearable =
              prod.wearableId && (player.inventory[prod.wearableId] || 0) > 0;
            const isEquipped =
              prod.wearableSlot &&
              prod.wearableId &&
              player.wearables[prod.wearableSlot] === prod.wearableId;
            const canAfford = player.gems >= prod.price;
            const previewId = prod.wearableId || Object.keys(prod.rewardItems)[0];
            const previewItem = ITEMS[previewId];
            const ownedQty = !prod.wearableId ? player.inventory[previewId] || 0 : 0;

            return (
              <div
                key={prod.id}
                className="p-3 bg-[#14151a] border border-[#282a34] rounded-[3px] flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start gap-3">
                  {prod.id === 'buy_world_lock' ? (
                    <img
                      src={worldLockImg}
                      alt="World Lock"
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-[3px] object-cover border border-[#3d3e47] shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-[3px] bg-[#1e2636] border border-[#3d3e47] shrink-0 flex items-center justify-center">
                      {previewItem && <ItemIcon itemId={previewItem.id} size={34} />}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-bold text-white flex items-baseline justify-between gap-2">
                      <span className="truncate">{prod.name}</span>
                      {ownedQty > 0 && (
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                          Owned: {ownedQty}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 font-sans leading-snug">
                      {prod.description}
                    </p>
                  </div>
                </div>

                {ownedWearable && prod.wearableSlot && prod.wearableId ? (
                  <button
                    type="button"
                    onClick={() => onToggleWearable(prod.wearableSlot!, prod.wearableId!)}
                    className={`w-full h-9 rounded-[3px] text-sm font-bold cursor-pointer whitespace-nowrap ${
                      isEquipped
                        ? 'bg-amber-600 hover:bg-amber-500 text-white border border-amber-900'
                        : 'game-btn'
                    }`}
                  >
                    {isEquipped ? 'Unequip' : 'Equip Wearable'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => onBuyProduct(prod.id)}
                    className="game-btn w-full h-9 rounded-[3px] text-sm font-bold tabular-nums cursor-pointer whitespace-nowrap"
                  >
                    {canAfford ? `Buy · ${prod.price.toLocaleString()} Gems` : `Need ${prod.price.toLocaleString()} Gems`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface SpliceModalProps {
  discovered: string[];
  onClose: () => void;
}

export const SpliceModal: React.FC<SpliceModalProps> = ({ discovered, onClose }) => {
  const [filterMode, setFilterMode] = useState<'all' | 'discovered' | 'undiscovered'>('all');
  const [search, setSearch] = useState('');
  const discoveredCount = SPLICING_RECIPES.filter((r) => discovered.includes(r.id)).length;
  const q = search.trim().toLowerCase();

  const visibleRecipes = SPLICING_RECIPES.filter((r) => {
    const done = discovered.includes(r.id);
    if (filterMode === 'discovered' && !done) return false;
    if (filterMode === 'undiscovered' && done) return false;
    if (q) {
      const text = `${ITEMS[r.seedA]?.name || ''} ${ITEMS[r.seedB]?.name || ''} ${ITEMS[r.resultSeed]?.name || ''}`.toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold text-white">Seed Splicing Guide</h2>
            <p className="text-xs text-slate-300 font-sans tabular-nums">
              Discovered {discoveredCount} / {SPLICING_RECIPES.length} recipes · Plant seed A, then plant seed B right on top!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(['all', 'discovered', 'undiscovered'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setFilterMode(m)}
                className={`px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer whitespace-nowrap capitalize ${
                  filterMode === m
                    ? 'bg-[#2d3e52] border border-[#f3e6b3] text-[#f3e6b3]'
                    : 'game-btn'
                }`}
              >
                {m === 'undiscovered' ? 'New' : m}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search seed or result..."
            className="game-input h-8 px-2.5 text-xs rounded-[3px] sm:w-44"
          />
        </div>

        <div className="space-y-2 max-h-[56vh] overflow-y-auto pr-1">
          {visibleRecipes.map((r) => {
            const a = ITEMS[r.seedA];
            const b = ITEMS[r.seedB];
            const res = ITEMS[r.resultSeed];
            const done = discovered.includes(r.id);

            return (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 p-3 bg-[#14151a] border border-[#282a34] rounded-[3px]"
              >
                <div className="flex items-center gap-2 flex-wrap text-sm font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-slate-100">
                    <span
                      className="w-3 h-3 rounded-full inline-block border border-black/50"
                      style={{ backgroundColor: a?.color }}
                    />
                    {a?.name}
                  </span>
                  <span className="text-slate-400">+</span>
                  <span className="inline-flex items-center gap-1.5 text-slate-100">
                    <span
                      className="w-3 h-3 rounded-full inline-block border border-black/50"
                      style={{ backgroundColor: b?.color }}
                    />
                    {b?.name}
                  </span>
                  <span className="text-slate-400">=</span>
                  <span className="inline-flex items-center gap-1.5 text-[#f3e6b3]">
                    <span
                      className="w-3 h-3 rounded-full inline-block border border-black/50"
                      style={{ backgroundColor: res?.color }}
                    />
                    {res?.name}
                  </span>
                </div>
                <span
                  className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
                    done ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {done ? 'Discovered' : `+${r.bonusGems} Gems`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface PauseModalProps {
  worldName: string;
  soundEnabled: boolean;
  skinColor?: string;
  wearables?: PlayerProfile['wearables'];
  onChangeColor?: () => void;
  onToggleSound: () => void;
  onResume: () => void;
  onRespawn: () => void;
  onSwitchWorld: () => void;
  onExitPortal: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  worldName,
  soundEnabled,
  skinColor,
  wearables,
  onChangeColor,
  onToggleSound,
  onResume,
  onRespawn,
  onSwitchWorld,
  onExitPortal,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div className="game-panel w-full max-w-sm p-5 space-y-3">
        <div className="text-center space-y-1">
          <h2 className="text-2xl font-bold text-white">Game Paused</h2>
          <p className="text-xs text-[#f3e6b3] font-sans">World: {worldName}</p>
        </div>

        {onChangeColor && (
          <div className="p-2.5 bg-[#14151a] border border-[#282a34] rounded-[3px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-12 h-12 rounded-[3px] bg-gradient-to-b from-[#1e3557] to-[#2e5280] border border-[#3d4d68] flex items-center justify-center shrink-0">
                <CharacterPreview skinColor={skinColor} wearables={wearables} size={44} />
              </div>
              <div className="text-left">
                <div className="text-xs font-bold text-white">Character Look</div>
                <div className="text-[11px] font-sans text-slate-400">No reset</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onChangeColor}
              className="game-btn px-3 h-9 rounded-[3px] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Change Color
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onResume}
          className="w-full h-11 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white cursor-pointer"
        >
          Resume Game
        </button>
        <button
          type="button"
          onClick={onSwitchWorld}
          className="game-btn w-full h-10 rounded-[3px] font-bold cursor-pointer"
        >
          Change World
        </button>
        <button
          type="button"
          onClick={onRespawn}
          className="game-btn w-full h-10 rounded-[3px] font-bold cursor-pointer"
        >
          Respawn at White Door
        </button>
        <div className="flex flex-col items-center">
          <button
            type="button"
            onClick={onToggleSound}
            className="game-btn w-full h-10 rounded-[3px] font-bold cursor-pointer"
          >
            {soundEnabled ? 'Sound: ON' : 'Sound: OFF'}
          </button>
          <span className="music-credit text-center">Made By Feat</span>
        </div>
        <button
          type="button"
          onClick={onExitPortal}
          className="w-full h-10 rounded-[3px] bg-rose-900/80 hover:bg-rose-800 border-2 border-rose-950 font-bold text-rose-100 cursor-pointer"
        >
          Return to Account Portal
        </button>
      </div>
    </div>
  );
};

interface WrenchModalProps {
  target: WrenchTarget;
  world: WorldData;
  player: PlayerProfile;
  allClans?: ClanSummary[];
  onUpdateWorldSettings: (updater: (prev: WorldData) => WorldData) => void;
  onWhisperPlayer: (username: string) => void;
  onTradePlayer: (username: string) => void;
  onFriendAction: (username: string, currentState: 'none' | 'incoming' | 'friends') => Promise<void> | void;
  onWarpMainWorld: (username: string) => Promise<void> | void;
  onReportPlayer: (username: string, reason: string, note: string) => Promise<boolean>;
  onQuickCommand: (cmdText: string) => void;
  onConfigureVending: (
    tx: number,
    ty: number,
    payload: {
      action: 'stock' | 'withdraw' | 'collect';
      itemId?: string;
      addStock?: number;
      currency?: VendingCurrency;
      priceLocks?: number;
    },
  ) => void;
  onBuyVending: (tx: number, ty: number, qty: number) => void;
  onSaveSign: (tx: number, ty: number, text: string) => void;
  onOpenSkinColor?: () => void;
  onClose: () => void;
}

export const WrenchModal: React.FC<WrenchModalProps> = ({
  target,
  world,
  player,
  allClans = [],
  onUpdateWorldSettings,
  onWhisperPlayer,
  onTradePlayer,
  onFriendAction,
  onWarpMainWorld,
  onReportPlayer,
  onQuickCommand,
  onConfigureVending,
  onBuyVending,
  onSaveSign,
  onOpenSkinColor,
  onClose,
}) => {
  const currentUsername = player.username;
  const currentGems = player.gems;
  const ownedWorldLocks = player.inventory.world_lock || 0;
  const ownedTitaniumLocks = player.inventory.titanium_lock || 0;
  const isViewerMod = isCreatorMod(currentUsername);
  const [accessInput, setAccessInput] = useState('');
  const [selectedClanGrantId, setSelectedClanGrantId] = useState('');
  const [showVendingTab, setShowVendingTab] = useState(target.kind === 'vending');
  const [buyQty, setBuyQty] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Scam / Trade Fraud');
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [friendBusy, setFriendBusy] = useState(false);

  const sellableItems = Object.entries(player.inventory).filter(
    ([id, qty]) => id !== 'fist' && id !== 'wrench' && qty > 0 && ITEMS[id],
  );
  const existingVend =
    target.kind === 'vending' || (target.kind === 'small_lock' && target.lockId === 'vending_lock')
      ? world.vendingMachines?.[`${target.tx},${target.ty}`]
      : undefined;

  const [vendItemId, setVendItemId] = useState<string>(
    existingVend?.itemId || sellableItems[0]?.[0] || '',
  );
  const [vendAddStock, setVendAddStock] = useState<number>(1);
  const [vendCurrency, setVendCurrency] = useState<VendingCurrency>(
    existingVend?.currency === 'titanium_lock' ? 'titanium_lock' : 'world_lock',
  );
  const [vendPrice, setVendPrice] = useState<number>(Math.max(1, existingVend?.priceLocks ?? 1));
  const [signDraft, setSignDraft] = useState<string>(target.kind === 'sign' ? target.text : '');

  if (target.kind === 'player') {
    const isFounder = isCreatorMod(target.username);
    const isTopFounder = isStudioFounder(target.username);
    const hatName = target.wearables.hat ? ITEMS[target.wearables.hat]?.name : 'None';
    const wingsName = target.wearables.wings ? ITEMS[target.wearables.wings]?.name : 'None';
    const toolName = target.wearables.tool ? ITEMS[target.wearables.tool]?.name : 'None';

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
        <div className="game-panel w-full max-w-md p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-16 h-16 rounded-[3px] bg-gradient-to-b from-[#1e3557] to-[#2e5280] border border-[#3d4d68] flex items-center justify-center shrink-0">
                <CharacterPreview
                  skinColor={target.isSelf ? player.skinColor : target.skinColor}
                  wearables={target.wearables}
                  size={60}
                />
              </div>
              <div className="min-w-0">
                <h2 className="text-2xl font-bold text-white flex items-center gap-2 flex-wrap">
                  {target.clanTag && (
                    <span className="px-2 py-0.5 text-xs font-mono font-bold rounded-[3px] bg-cyan-900/90 border border-cyan-500/70 text-cyan-200">
                      [{target.clanTag}]
                    </span>
                  )}
                  <span className={isFounder ? 'rainbow-name' : ''}>{target.username}</span>
                </h2>
                <p className="text-xs text-[#f3e6b3] font-sans">
                  {isTopFounder
                    ? 'Creator · Studio Mod'
                    : isFounder
                    ? 'Staff · Studio Mod'
                    : 'Breaworlds 2 Builder'}{' '}
                  ·{' '}
                  {world.owner &&
                  world.owner.toLowerCase() === target.username.toLowerCase() &&
                  (!world.invisibleLock || target.isSelf || isViewerMod)
                    ? `Owner of ${world.name}`
                    : `Visiting ${world.name}`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer shrink-0"
            >
              Close
            </button>
          </div>

          <div className="p-3 bg-[#14151a] border border-[#282a34] rounded-[3px] space-y-1.5 text-sm font-sans">
            <div className="flex justify-between">
              <span className="text-slate-400">Headwear</span>
              <span className="text-slate-100 font-semibold">{hatName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Wings / Pack</span>
              <span className="text-slate-100 font-semibold">{wingsName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Tool</span>
              <span className="text-slate-100 font-semibold">{toolName}</span>
            </div>
            {target.isSelf && (
              <div className="flex justify-between pt-1 border-t border-[#282a34]">
                <span className="text-slate-400">Gems</span>
                <span className="text-emerald-300 font-mono font-bold tabular-nums">
                  {currentGems.toLocaleString()}
                </span>
              </div>
            )}
          </div>

          {target.isSelf && onOpenSkinColor && (
            <button
              type="button"
              onClick={onOpenSkinColor}
              className="game-btn w-full h-10 rounded-[3px] font-bold cursor-pointer"
            >
              Change Color
            </button>
          )}

          {!target.isSelf && (() => {
            const targetLow = target.username.toLowerCase();
            const isFriend = (player.friends || []).some((f) => f.toLowerCase() === targetLow);
            const hasIncomingReq = (player.friendRequests || []).some((r) => r.toLowerCase() === targetLow);
            const friendStatus: 'none' | 'incoming' | 'friends' = isFriend
              ? 'friends'
              : hasIncomingReq
              ? 'incoming'
              : 'none';
            const reportReasons = [
              'Scam / Trade Fraud',
              'Griefing / Trolling',
              'Inappropriate Chat',
              'Hacking / Exploiting',
            ];

            return (
              <div className="space-y-2.5">
                {/* Primary 4 Player Buttons: 1- Trade, 2- Add Friend, 3- Warp Main World, 4- Report */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onTradePlayer(target.username);
                    }}
                    className="h-10 px-3 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-sm text-white cursor-pointer whitespace-nowrap"
                  >
                    1 · Trade
                  </button>

                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={async () => {
                      setFriendBusy(true);
                      try {
                        await onFriendAction(target.username, friendStatus);
                      } finally {
                        setFriendBusy(false);
                      }
                    }}
                    className={`h-10 px-3 rounded-[3px] border-2 font-bold text-sm cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                      friendStatus === 'friends'
                        ? 'bg-cyan-900/90 hover:bg-cyan-800 border-cyan-600 text-cyan-100'
                        : friendStatus === 'incoming'
                        ? 'bg-amber-600 hover:bg-amber-500 border-amber-900 text-white'
                        : 'bg-sky-700 hover:bg-sky-600 border-sky-950 text-white'
                    }`}
                  >
                    {friendBusy
                      ? 'Saving...'
                      : friendStatus === 'friends'
                      ? '2 · Friend ✓'
                      : friendStatus === 'incoming'
                      ? '2 · Accept Friend'
                      : '2 · Add Friend'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      void onWarpMainWorld(target.username);
                    }}
                    className="h-10 px-3 rounded-[3px] bg-amber-700 hover:bg-amber-600 border-2 border-amber-950 font-bold text-sm text-[#fff6d6] cursor-pointer whitespace-nowrap"
                  >
                    3 · Warp Main World
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportOpen((prev) => !prev)}
                    className={`h-10 px-3 rounded-[3px] border-2 font-bold text-sm cursor-pointer whitespace-nowrap ${
                      reportOpen
                        ? 'bg-rose-800 border-rose-500 text-white'
                        : 'bg-rose-900/90 hover:bg-rose-800 border-rose-950 text-rose-100'
                    }`}
                  >
                    4 · Report
                  </button>
                </div>

                {reportOpen && (
                  <div className="p-3 bg-[#14151a] border border-rose-500/60 rounded-[3px] space-y-2">
                    <div className="text-xs font-bold text-rose-200 uppercase tracking-wider">
                      Report {target.username}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {reportReasons.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setReportReason(r)}
                          className={`px-2 py-1.5 rounded-[2px] text-[11px] font-sans font-semibold border text-left cursor-pointer ${
                            reportReason === r
                              ? 'bg-rose-900/80 border-rose-400 text-white'
                              : 'bg-[#1b2230] border-[#343b4a] text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      maxLength={140}
                      value={reportNote}
                      onChange={(e) => setReportNote(e.target.value)}
                      placeholder="Optional details for Studio Mods..."
                      className="w-full h-8 px-2.5 bg-[#0f131b] border border-[#343b4a] rounded-[2px] text-xs font-sans text-white placeholder:text-slate-500"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={reportBusy}
                        onClick={async () => {
                          setReportBusy(true);
                          const ok = await onReportPlayer(target.username, reportReason, reportNote);
                          setReportBusy(false);
                          if (ok) {
                            setReportOpen(false);
                            onClose();
                          }
                        }}
                        className="flex-1 h-8 rounded-[2px] bg-rose-700 hover:bg-rose-600 border border-rose-950 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                      >
                        {reportBusy ? 'Submitting...' : 'Submit Report'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportOpen(false)}
                        className="game-btn px-3 h-8 rounded-[2px] text-xs font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onWhisperPlayer(target.username);
                  }}
                  className="game-btn w-full h-9 rounded-[3px] text-xs font-bold cursor-pointer"
                >
                  Whisper {target.username}
                </button>

                {!isFounder && (
                  <div className="flex flex-wrap gap-1.5">
                    {(isViewerMod ||
                      (world.owner &&
                        (world.owner.toLowerCase() === currentUsername.toLowerCase() ||
                          (world.worldAccess || []).some((n) => n.toLowerCase() === currentUsername.toLowerCase()) ||
                          (player.clanId && (world.worldClanAccess || []).includes(player.clanId))))) && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onQuickCommand(`/kick ${target.username}`);
                        }}
                        className="game-btn flex-1 h-8 px-3 rounded-[3px] text-xs font-bold cursor-pointer"
                      >
                        Kick
                      </button>
                    )}
                    {isViewerMod && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onQuickCommand(`/kill ${target.username}`);
                          }}
                          className="game-btn flex-1 h-8 px-3 rounded-[3px] text-xs font-bold cursor-pointer"
                        >
                          Zap (/kill)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onQuickCommand(`/mute ${target.username} 10`);
                          }}
                          className="game-btn flex-1 h-8 px-3 rounded-[3px] text-xs font-bold cursor-pointer"
                        >
                          Mute 10m
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onQuickCommand(`/ban ${target.username}`);
                          }}
                          className="px-3 h-8 rounded-[3px] bg-rose-900/90 hover:bg-rose-800 border border-rose-950 text-xs font-bold text-rose-100 cursor-pointer"
                        >
                          Ban
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>
    );
  }

  if (
    target.kind === 'vending' ||
    (target.kind === 'small_lock' && target.lockId === 'vending_lock' && showVendingTab)
  ) {
    const vend = world.vendingMachines?.[`${target.tx},${target.ty}`];
    const owner = vend?.owner || target.owner;
    const isVendOwnerMod = isCreatorMod(owner);
    const isOwner = owner.toLowerCase() === currentUsername.toLowerCase() || isViewerMod;
    const stockItem = vend?.itemId ? ITEMS[vend.itemId] : null;
    const activeItemChoice = vend?.itemId && vend.stock > 0 ? vend.itemId : vendItemId;
    const ownedOfChoice = activeItemChoice ? player.inventory[activeItemChoice] || 0 : 0;
    const activeCurrency: VendingCurrency =
      vend?.currency === 'titanium_lock' ? 'titanium_lock' : 'world_lock';
    const currencyName = activeCurrency === 'titanium_lock' ? 'Titanium Lock' : 'World Lock';
    const currencyShort = activeCurrency === 'titanium_lock' ? 'TL' : 'WL';
    const unitPrice = Math.max(1, Math.floor(vend?.priceLocks ?? 1));
    const buyerCurrencyOwned = activeCurrency === 'titanium_lock' ? ownedTitaniumLocks : ownedWorldLocks;
    const totalBuyCost = unitPrice * buyQty;
    const earnedWL = Math.max(0, Math.floor(vend?.earnedWorldLocks || 0));
    const earnedTL = Math.max(0, Math.floor(vend?.earnedTitaniumLocks || 0));

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
        <div className="game-panel w-full max-w-md p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-white">
                {target.kind === 'small_lock' ? 'Vending Lock Shop' : 'Vending Machine'}
              </h2>
              <p className="text-xs text-[#f3e6b3] font-sans">
                Owner:{' '}
                <span className={isVendOwnerMod ? 'rainbow-name font-bold' : 'font-semibold'}>
                  {owner}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {target.kind === 'small_lock' && (
                <button
                  type="button"
                  onClick={() => setShowVendingTab(false)}
                  className="game-btn px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer"
                >
                  Lock Access
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          <div className="p-3 bg-[#14151a] border border-[#282a34] rounded-[3px] space-y-1.5 text-sm font-sans">
            <div className="flex justify-between">
              <span className="text-slate-400">Item For Sale</span>
              <span className="text-white font-bold">{stockItem ? stockItem.name : 'Empty'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">In Stock</span>
              <span className="text-amber-300 font-mono font-bold tabular-nums">
                {vend?.stock || 0}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Price Each</span>
              <span className={activeCurrency === 'titanium_lock' ? 'text-cyan-300 font-mono font-bold tabular-nums' : 'text-amber-300 font-mono font-bold tabular-nums'}>
                {vend?.itemId ? `${unitPrice} ${currencyName}${unitPrice === 1 ? '' : 's'}` : 'Not Set'}
              </span>
            </div>
            <div className="flex justify-between pt-1 border-t border-[#282a34] text-xs">
              <span className="text-slate-400">Your Locks</span>
              <span className="text-slate-200 font-mono font-bold">
                {ownedWorldLocks} WL · {ownedTitaniumLocks} TL
              </span>
            </div>
          </div>

          {stockItem && (vend?.stock || 0) > 0 && (() => {
            const safeBuyQty = Math.max(1, Math.min(vend!.stock, Math.floor(buyQty || 1)));
            const safeTotalCost = unitPrice * safeBuyQty;
            const isSelfBuy = owner.toLowerCase() === currentUsername.toLowerCase();
            return (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={Math.min(99, vend!.stock)}
                  value={safeBuyQty}
                  onChange={(e) => setBuyQty(Math.max(1, Math.min(vend!.stock, Number(e.target.value) || 1)))}
                  className="game-input w-20 h-10 px-2.5 text-sm font-mono font-bold rounded-[3px]"
                />
                <button
                  type="button"
                  disabled={!isSelfBuy && buyerCurrencyOwned < safeTotalCost}
                  onClick={() => onBuyVending(target.tx, target.ty, safeBuyQty)}
                  className="flex-1 h-10 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white text-sm cursor-pointer disabled:opacity-50"
                >
                  Buy {safeBuyQty} · {isSelfBuy ? 'Free (Owner)' : `${safeTotalCost} ${currencyShort}`}
                </button>
              </div>
            );
          })()}

          {isOwner && (
            <div className="pt-3 border-t border-[#282a34] space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-sans text-slate-300 font-semibold">Owner Stocking (Lock Trade)</p>
                {(earnedWL > 0 || earnedTL > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      onConfigureVending(target.tx, target.ty, { action: 'collect' })
                    }
                    className="px-2.5 py-1 rounded-[3px] bg-cyan-700 hover:bg-cyan-600 border border-cyan-950 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Collect {earnedWL > 0 ? `${earnedWL} WL` : ''}{earnedWL > 0 && earnedTL > 0 ? ' + ' : ''}{earnedTL > 0 ? `${earnedTL} TL` : ''}
                  </button>
                )}
              </div>
              {!(vend?.itemId && vend.stock > 0) && (
                <select
                  value={activeItemChoice}
                  onChange={(e) => setVendItemId(e.target.value)}
                  className="game-input w-full h-10 px-2.5 text-sm rounded-[3px]"
                >
                  {sellableItems.length === 0 ? (
                    <option value="">No items in bag to sell</option>
                  ) : (
                    sellableItems.map(([id, qty]) => (
                      <option key={id} value={id}>
                        {ITEMS[id]?.name} (Own: {qty})
                      </option>
                    ))
                  )}
                </select>
              )}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">
                    Add Qty ({ownedOfChoice})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={ownedOfChoice}
                    value={vendAddStock}
                    onChange={(e) => setVendAddStock(Math.max(0, Number(e.target.value) || 0))}
                    className="game-input w-full h-9 px-2 text-sm font-mono rounded-[3px]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">
                    Currency
                  </label>
                  <select
                    value={vendCurrency}
                    onChange={(e) =>
                      setVendCurrency(e.target.value === 'titanium_lock' ? 'titanium_lock' : 'world_lock')
                    }
                    className="game-input w-full h-9 px-2 text-xs font-semibold rounded-[3px]"
                  >
                    <option value="world_lock">World Lock</option>
                    <option value="titanium_lock">Titanium Lock</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">
                    Price ({vendCurrency === 'titanium_lock' ? 'TL' : 'WL'})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={vendPrice}
                    onChange={(e) => setVendPrice(Math.max(1, Math.min(999, Number(e.target.value) || 1)))}
                    className="game-input w-full h-9 px-2 text-sm font-mono rounded-[3px]"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!activeItemChoice}
                  onClick={() =>
                    onConfigureVending(target.tx, target.ty, {
                      action: 'stock',
                      itemId: activeItemChoice,
                      addStock: Math.min(ownedOfChoice, vendAddStock),
                      currency: vendCurrency,
                      priceLocks: vendPrice,
                    })
                  }
                  className="game-btn flex-1 h-9 rounded-[3px] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Save &amp; Stock
                </button>
                {vend && (vend.stock > 0 || earnedWL > 0 || earnedTL > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      onConfigureVending(target.tx, target.ty, { action: 'withdraw' })
                    }
                    className="px-3 h-9 rounded-[3px] bg-amber-700 hover:bg-amber-600 border border-amber-950 text-xs font-bold text-white cursor-pointer"
                  >
                    Withdraw All
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (target.kind === 'sign') {
    const lowUser = currentUsername.toLowerCase();
    const canEditSign =
      !world.owner ||
      world.owner.toLowerCase() === lowUser ||
      isViewerMod ||
      (world.worldAccess || []).some((n) => n.toLowerCase() === lowUser) ||
      Boolean(player.clanId && (world.worldClanAccess || []).includes(player.clanId));
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
        <div className="game-panel w-full max-w-md p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-white">Wooden Sign</h2>
            <button
              type="button"
              onClick={onClose}
              className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
            >
              Close
            </button>
          </div>
          {canEditSign ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSaveSign(target.tx, target.ty, signDraft);
                onClose();
              }}
              className="space-y-3"
            >
              <input
                type="text"
                maxLength={120}
                value={signDraft}
                onChange={(e) => setSignDraft(e.target.value)}
                placeholder="Write a message for visitors..."
                className="game-input w-full h-11 px-3 text-sm rounded-[3px]"
              />
              <button
                type="submit"
                className="w-full h-10 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white text-sm cursor-pointer"
              >
                Save Sign
              </button>
            </form>
          ) : (
            <div className="p-3 bg-[#14151a] border border-[#282a34] rounded-[3px] text-sm text-amber-200 font-sans">
              {target.text || 'This sign is blank.'}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (target.kind === 'world_lock' || target.kind === 'small_lock') {
    const isWorldLock = target.kind === 'world_lock';
    const isInvisible = isWorldLock && Boolean(world.invisibleLock);
    const lockName = isInvisible
      ? 'Invisible Studio Lock'
      : ITEMS[target.lockId]?.name || (isWorldLock ? 'World Lock' : 'Small Lock');
    const areaSpan = target.kind === 'small_lock' ? target.radius * 2 + 1 : 0;
    const lowUser = currentUsername.toLowerCase();
    const isOwner =
      (target.owner && target.owner.toLowerCase() === lowUser) ||
      (isWorldLock && isViewerMod && Boolean(world.invisibleLock));
    const accessList = isWorldLock
      ? world.worldAccess || []
      : world.smallLocks.find((l) => l.x === target.tx && l.y === target.ty)?.access || [];
    const clanAccessList = isWorldLock
      ? world.worldClanAccess || []
      : world.smallLocks.find((l) => l.x === target.tx && l.y === target.ty)?.clanAccess || [];
    const availableClansToGrant = allClans.filter((c) => !clanAccessList.includes(c.id));

    const handleAddAccess = (e: React.FormEvent) => {
      e.preventDefault();
      const name = accessInput.trim();
      if (
        !name ||
        name.toLowerCase() === lowUser ||
        accessList.some((n) => n.toLowerCase() === name.toLowerCase())
      ) {
        return;
      }
      onUpdateWorldSettings((prev) => {
        if (isWorldLock) {
          return {
            ...prev,
            worldAccess: [...(prev.worldAccess || []), name],
          };
        }
        return {
          ...prev,
          smallLocks: prev.smallLocks.map((l) =>
            l.x === target.tx && l.y === target.ty
              ? { ...l, access: [...(l.access || []), name] }
              : l,
          ),
        };
      });
      setAccessInput('');
    };

    const handleRemoveAccess = (name: string) => {
      onUpdateWorldSettings((prev) => {
        if (isWorldLock) {
          return {
            ...prev,
            worldAccess: (prev.worldAccess || []).filter((n) => n !== name),
          };
        }
        return {
          ...prev,
          smallLocks: prev.smallLocks.map((l) =>
            l.x === target.tx && l.y === target.ty
              ? { ...l, access: (l.access || []).filter((n) => n !== name) }
              : l,
          ),
        };
      });
    };

    const handleGrantClanAccess = (clanId: string) => {
      if (!clanId || clanAccessList.includes(clanId)) return;
      onUpdateWorldSettings((prev) => {
        if (isWorldLock) {
          return {
            ...prev,
            worldClanAccess: [...(prev.worldClanAccess || []), clanId],
          };
        }
        return {
          ...prev,
          smallLocks: prev.smallLocks.map((l) =>
            l.x === target.tx && l.y === target.ty
              ? { ...l, clanAccess: [...(l.clanAccess || []), clanId] }
              : l,
          ),
        };
      });
      setSelectedClanGrantId('');
    };

    const handleRemoveClanAccess = (clanId: string) => {
      onUpdateWorldSettings((prev) => {
        if (isWorldLock) {
          return {
            ...prev,
            worldClanAccess: (prev.worldClanAccess || []).filter((cid) => cid !== clanId),
          };
        }
        return {
          ...prev,
          smallLocks: prev.smallLocks.map((l) =>
            l.x === target.tx && l.y === target.ty
              ? { ...l, clanAccess: (l.clanAccess || []).filter((cid) => cid !== clanId) }
              : l,
          ),
        };
      });
    };

    const themes: Array<WorldData['theme']> = ['winter', 'meadow', 'cavern', 'sky'];

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
        <div className="game-panel w-full max-w-md p-5 space-y-4 max-h-[88vh] overflow-y-auto">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-white">{lockName}</h2>
              <p className="text-xs text-[#f3e6b3] font-sans">
                {target.owner ? (
                  <>
                    Owned by{' '}
                    <span className={isCreatorMod(target.owner) ? 'font-bold rainbow-name' : ''}>
                      {target.owner}
                    </span>
                  </>
                ) : (
                  'Unclaimed'
                )}{' '}
                ·{' '}
                {isInvisible
                  ? 'Hidden from visitors — looks open, truly locked!'
                  : isWorldLock
                  ? 'Protects Entire World'
                  : `Protects ${areaSpan}x${areaSpan} Area`}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {target.kind === 'small_lock' && target.lockId === 'vending_lock' && (
                <button
                  type="button"
                  onClick={() => setShowVendingTab(true)}
                  className="px-2.5 py-1 text-xs font-bold rounded-[3px] bg-emerald-700 hover:bg-emerald-600 text-white cursor-pointer"
                >
                  Vending Shop
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          {isOwner ? (
            <>
              <div className="space-y-2">
                <p className="text-xs font-sans text-slate-300">
                  Trusted Builders ({accessList.length})
                </p>
                <form onSubmit={handleAddAccess} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add player username..."
                    value={accessInput}
                    onChange={(e) => setAccessInput(e.target.value)}
                    maxLength={20}
                    className="game-input flex-1 h-10 px-3 text-sm rounded-[3px]"
                  />
                  <button
                    type="submit"
                    className="px-4 h-10 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white text-sm cursor-pointer whitespace-nowrap"
                  >
                    Grant Access
                  </button>
                </form>

                {accessList.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {accessList.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => handleRemoveAccess(name)}
                        title="Click to remove access"
                        className="game-btn px-2.5 py-1 text-xs font-semibold rounded-[3px] cursor-pointer"
                      >
                        {name} ×
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 font-sans">
                    No individual players added yet.
                  </p>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-[#282a34]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-xs font-sans text-cyan-200 font-semibold">
                    Trusted Guilds ({clanAccessList.length})
                  </p>
                  {player.clanId && (
                    <button
                      type="button"
                      onClick={() =>
                        clanAccessList.includes(player.clanId!)
                          ? handleRemoveClanAccess(player.clanId!)
                          : handleGrantClanAccess(player.clanId!)
                      }
                      className={`px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer whitespace-nowrap border ${
                        clanAccessList.includes(player.clanId)
                          ? 'bg-rose-900/80 hover:bg-rose-800 border-rose-950 text-rose-100'
                          : 'bg-cyan-700 hover:bg-cyan-600 border-cyan-950 text-white'
                      }`}
                    >
                      {clanAccessList.includes(player.clanId)
                        ? `Remove My Guild [${player.clanTag}]`
                        : `Share with My Guild [${player.clanTag}]`}
                    </button>
                  )}
                </div>

                {availableClansToGrant.length > 0 && (
                  <div className="flex gap-2">
                    <select
                      value={selectedClanGrantId}
                      onChange={(e) => setSelectedClanGrantId(e.target.value)}
                      className="game-input flex-1 h-9 px-2.5 text-xs font-semibold rounded-[3px]"
                    >
                      <option value="">Select another guild to grant access...</option>
                      {availableClansToGrant.map((c) => (
                        <option key={c.id} value={c.id}>
                          [{c.tag}] {c.name} ({c.memberCount} members)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedClanGrantId}
                      onClick={() => handleGrantClanAccess(selectedClanGrantId)}
                      className="px-3 h-9 rounded-[3px] bg-cyan-700 hover:bg-cyan-600 border border-cyan-950 font-bold text-white text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      Grant Guild
                    </button>
                  </div>
                )}

                {clanAccessList.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {clanAccessList.map((cid) => {
                      const info = allClans.find((c) => c.id === cid);
                      return (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => handleRemoveClanAccess(cid)}
                          title="Click to revoke guild lock access"
                          className="px-2.5 py-1 text-xs font-semibold rounded-[3px] bg-cyan-950/90 hover:bg-rose-950 border border-cyan-600/70 text-cyan-200 cursor-pointer"
                        >
                          {info ? `[${info.tag}] ${info.name}` : cid} ×
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 font-sans">
                    No guilds have shared access to this lock yet.
                  </p>
                )}
              </div>

              {isWorldLock && (
                <div className="space-y-2 pt-2 border-t border-[#282a34]">
                  <p className="text-xs font-sans text-slate-300">World Sky Theme</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {themes.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() =>
                          onUpdateWorldSettings((prev) => ({ ...prev, theme: t }))
                        }
                        className={`h-9 rounded-[3px] text-xs font-bold capitalize cursor-pointer ${
                          world.theme === t
                            ? 'bg-[#2d3e52] border-2 border-[#f3e6b3] text-[#f3e6b3]'
                            : 'game-btn'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-400 font-sans">
                Tip: Punch the lock with your Fist to pick it back up.
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-200 font-sans">
              This lock belongs to <span className="font-bold text-[#f3e6b3]">{target.owner || 'someone'}</span>.
              {accessList.some((n) => n.toLowerCase() === lowUser) ||
              (player.clanId && clanAccessList.includes(player.clanId))
                ? ' You have builder access!'
                : ' Ask the owner to add your username or clan with their Wrench.'}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (target.kind === 'tree') {
    const seed = ITEMS[target.seedId];
    const elapsed = Date.now() - target.plantedAt;
    const pct = Math.min(100, Math.floor((elapsed / Math.max(1, target.growDurationMs)) * 100));
    const secsLeft = Math.max(0, Math.ceil((target.growDurationMs - elapsed) / 1000));

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
        <div className="game-panel w-full max-w-sm p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-white">{seed?.name || 'Tree'}</h2>
            <button
              type="button"
              onClick={onClose}
              className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
            >
              Close
            </button>
          </div>
          <p className="text-xs text-slate-300 font-sans">{seed?.description}</p>
          <div className="p-3 bg-[#14151a] border border-[#282a34] rounded-[3px] text-sm font-sans space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-400">Growth</span>
              <span className="font-mono font-bold tabular-nums text-emerald-300">{pct}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Status</span>
              <span className="font-semibold text-[#f3e6b3] tabular-nums">
                {pct >= 100 ? 'Ready to harvest!' : `${secsLeft}s remaining`}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const item = ITEMS[target.tileId];
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-sm p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">{item?.name || 'Block'}</h2>
          <button
            type="button"
            onClick={onClose}
            className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
          >
            Close
          </button>
        </div>
        <p className="text-sm text-slate-200 font-sans">
          {item?.description || 'An empty space in the world.'}
        </p>
        {item && (
          <div className="text-xs text-slate-400 font-sans tabular-nums">
            Category: {item.category} · Hardness: {item.hardness >= 999 ? 'Unbreakable' : item.hardness} · Rarity {item.rarity}
          </div>
        )}
      </div>
    </div>
  );
};

interface ItemActionModalProps {
  mode: 'drop' | 'trash';
  itemId: string;
  ownedCount: number;
  onConfirm: (mode: 'drop' | 'trash', itemId: string, amount: number) => void;
  onClose: () => void;
}

export const ItemActionModal: React.FC<ItemActionModalProps> = ({
  mode,
  itemId,
  ownedCount,
  onConfirm,
  onClose,
}) => {
  const item = ITEMS[itemId];
  const [amount, setAmount] = useState<number>(Math.min(1, ownedCount));

  if (!item || ownedCount <= 0) return null;

  const clamped = Math.max(1, Math.min(ownedCount, Math.floor(amount || 1)));

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-sm p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold text-white">
            {mode === 'drop' ? `Drop ${item.name}` : `Trash ${item.name}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
          >
            Close
          </button>
        </div>

        <p className="text-xs text-slate-300 font-sans">
          {mode === 'drop'
            ? `Choose how many to drop on the ground in this world (You have ${ownedCount}).`
            : `Warning: Trashed items are destroyed permanently (You have ${ownedCount}).`}
        </p>

        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={ownedCount}
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            className="game-input flex-1 h-11 px-3 text-base font-mono font-bold tabular-nums rounded-[3px]"
          />
          <button
            type="button"
            onClick={() => setAmount(1)}
            className="game-btn h-11 px-3 text-xs font-bold rounded-[3px] cursor-pointer"
          >
            1
          </button>
          {ownedCount >= 5 && (
            <button
              type="button"
              onClick={() => setAmount(5)}
              className="game-btn h-11 px-3 text-xs font-bold rounded-[3px] cursor-pointer"
            >
              5
            </button>
          )}
          <button
            type="button"
            onClick={() => setAmount(ownedCount)}
            className="game-btn h-11 px-3 text-xs font-bold rounded-[3px] cursor-pointer"
          >
            All ({ownedCount})
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onConfirm(mode, itemId, clamped);
            onClose();
          }}
          className={`w-full h-11 rounded-[3px] border-2 font-bold text-white cursor-pointer ${
            mode === 'trash'
              ? 'bg-rose-700 hover:bg-rose-600 border-rose-950'
              : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-900'
          }`}
        >
          {mode === 'drop' ? `Drop ${clamped} ${item.name}` : `Trash ${clamped} ${item.name}`}
        </button>
      </div>
    </div>
  );
};

interface BackpackModalProps {
  player: PlayerProfile;
  selectedItemId: string;
  onSelectItem: (itemId: string) => void;
  onToggleWearable: (slot: 'hat' | 'wings' | 'tool', itemId: string) => void;
  onOpenItemAction: (mode: 'drop' | 'trash', itemId: string) => void;
  onChangeColor?: () => void;
  onClose: () => void;
}

export const BackpackModal: React.FC<BackpackModalProps> = ({
  player,
  selectedItemId,
  onSelectItem,
  onToggleWearable,
  onOpenItemAction,
  onChangeColor,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const entries = Object.entries(player.inventory)
    .filter(([id, count]) => {
      if (id === 'fist' || id === 'wrench' || count <= 0 || !ITEMS[id]) return false;
      if (!q) return true;
      return ITEMS[id].name.toLowerCase().includes(q) || id.toLowerCase().includes(q);
    })
    .sort(([a], [b]) => ITEMS[a].name.localeCompare(ITEMS[b].name));

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-2xl font-bold text-white">Backpack</h2>
            <p className="text-xs text-slate-300 font-sans">
              Equip wings, jetpacks &amp; hats, hold items in your hand, or drop and trash extras.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onChangeColor && (
              <button
                type="button"
                onClick={onChangeColor}
                className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer whitespace-nowrap"
              >
                Change Color
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter backpack items..."
          className="game-input w-full h-9 px-3 text-sm rounded-[3px]"
        />

        {entries.length === 0 ? (
          <p className="text-sm text-slate-300 font-sans py-6 text-center">
            {q
              ? `No items matching "${query}".`
              : 'Your backpack has no extra blocks or seeds yet. Break blocks or visit the Shop!'}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[56vh] overflow-y-auto pr-1">
            {entries.map(([id, count]) => {
              const item = ITEMS[id];
              const isSelected = selectedItemId === id;
              const wearableSlot = item.wearableSlot || null;
              const isEquipped = wearableSlot ? player.wearables[wearableSlot] === id : false;

              return (
                <div
                  key={id}
                  className={`p-3 rounded-[3px] border flex items-center justify-between gap-2.5 ${
                    isSelected
                      ? 'bg-[#2d3e52] border-[#f3e6b3]'
                      : 'bg-[#14151a] border-[#282a34]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-[3px] bg-[#1b2230] border border-[#343b4a] flex items-center justify-center shrink-0">
                      <ItemIcon itemId={id} size={26} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{item.name}</div>
                      <div className="text-xs font-mono tabular-nums text-slate-300">
                        Qty: {count}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {wearableSlot ? (
                      <button
                        type="button"
                        onClick={() => onToggleWearable(wearableSlot, id)}
                        className={`px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer ${
                          isEquipped
                            ? 'bg-amber-600 hover:bg-amber-500 text-white border border-amber-900'
                            : 'game-btn'
                        }`}
                      >
                        {isEquipped ? 'Unequip' : 'Equip'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectItem(id);
                          onClose();
                        }}
                        className="game-btn px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer"
                      >
                        Hold
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenItemAction('drop', id)}
                      className="game-btn px-2 py-1 text-xs font-bold rounded-[3px] cursor-pointer"
                    >
                      Drop
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenItemAction('trash', id)}
                      className="px-2 py-1 text-xs font-bold rounded-[3px] bg-rose-900/80 hover:bg-rose-800 border border-rose-950 text-rose-100 cursor-pointer"
                    >
                      Trash
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface ClanModalProps {
  player: PlayerProfile;
  clan: ClanData | null;
  allClans: ClanSummary[];
  clanChatMessages: ChatMessage[];
  world: WorldData;
  isAuthenticated: boolean;
  offlineSandbox: boolean;
  onRefreshClans: () => void;
  onCreateClan: (name: string, tag: string, description: string) => Promise<void>;
  onJoinClan: (clanId: string) => Promise<void>;
  onLeaveClan: () => Promise<void>;
  onManageClan: (payload: {
    action: 'promote' | 'demote' | 'kick' | 'update_desc';
    target?: string;
    description?: string;
  }) => Promise<void>;
  onSendClanChat: (text: string) => Promise<void>;
  onToggleWorldClanAccess: (clanId: string, grant: boolean) => void;
  onClose: () => void;
}

export const ClanModal: React.FC<ClanModalProps> = ({
  player,
  clan,
  allClans,
  clanChatMessages,
  world,
  isAuthenticated,
  offlineSandbox,
  onRefreshClans,
  onCreateClan,
  onJoinClan,
  onLeaveClan,
  onManageClan,
  onSendClanChat,
  onToggleWorldClanAccess,
  onClose,
}) => {
  const [noClanTab, setNoClanTab] = useState<'browse' | 'create'>('browse');
  const [memberTab, setMemberTab] = useState<'members' | 'chat' | 'locks'>('members');
  const [searchQuery, setSearchQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [newTag, setNewTag] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [descDraft, setDescDraft] = useState(clan?.description || '');
  const [editingDesc, setEditingDesc] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDescDraft(clan?.description || '');
    setEditingDesc(false);
  }, [clan?.id, clan?.description]);

  useEffect(() => {
    if (memberTab === 'chat' && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [memberTab, clanChatMessages]);

  const lowUser = player.username.toLowerCase();
  const isViewerMod = isCreatorMod(player.username);
  const myMember = clan?.members.find((m) => m.username.toLowerCase() === lowUser);
  const isLeader = myMember?.role === 'leader';
  const isOfficerOrLeader = isLeader || myMember?.role === 'officer';

  const roleOrder: Record<'leader' | 'officer' | 'member', number> = {
    leader: 0,
    officer: 1,
    member: 2,
  };
  const sortedMembers = clan
    ? [...clan.members].sort(
        (a, b) => roleOrder[a.role] - roleOrder[b.role] || a.username.localeCompare(b.username),
      )
    : [];

  const q = searchQuery.trim().toLowerCase();
  const filteredClans = allClans.filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.tag.toLowerCase().includes(q) ||
      c.leader.toLowerCase().includes(q),
  );

  const isWorldOwner =
    Boolean(world.owner && world.owner.toLowerCase() === lowUser) ||
    (isViewerMod && Boolean(world.invisibleLock));
  const worldHasMyClan = Boolean(clan && (world.worldClanAccess || []).includes(clan.id));
  const myOwnedSmallLocks = world.smallLocks.filter((l) => l.owner.toLowerCase() === lowUser);

  const runBusy = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-2xl p-5 space-y-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            {clan ? (
              <>
                <h2 className="text-2xl font-bold text-white flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 text-xs font-mono font-bold rounded-[3px] bg-cyan-900/90 border border-cyan-400 text-cyan-200">
                    [{clan.tag}]
                  </span>
                  <span>{clan.name}</span>
                </h2>
                <p className="text-xs text-slate-300 font-sans mt-0.5">
                  {clan.members.length}/60 Members · Leader:{' '}
                  <span className={isCreatorMod(clan.leader) ? 'font-bold rainbow-name' : 'font-semibold text-[#f3e6b3]'}>
                    {clan.leader}
                  </span>
                </p>
              </>
            ) : (
              <>
                <h2 className="text-2xl font-bold text-white">Guilds</h2>
                <p className="text-xs text-slate-300 font-sans">
                  Team up with friends, share World Lock build access, and chat across worlds!
                </p>
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRefreshClans}
              className="game-btn px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {/* Guest / Offline notice */}
        {(offlineSandbox || !isAuthenticated) && (
          <div className="p-3 rounded-[3px] bg-amber-950/70 border border-amber-500/60 text-xs font-sans text-amber-100">
            {offlineSandbox
              ? 'Reconnecting to live multiplayer... Once connected, sign in with an account to create or join guilds and use cross-world Guild Chat.'
              : 'You are playing as a Guest. Sign in or register an online account from the Portal to create or join a guild!'}
          </div>
        )}

        {/* Not in a guild view */}
        {!clan ? (
          <div className="flex flex-col gap-3 min-h-0 flex-1">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setNoClanTab('browse')}
                className={`px-3 py-1.5 text-xs font-bold rounded-[3px] cursor-pointer ${
                  noClanTab === 'browse'
                    ? 'bg-[#2d3e52] border-2 border-[#f3e6b3] text-[#f3e6b3]'
                    : 'game-btn'
                }`}
              >
                Browse Guilds ({allClans.length})
              </button>
              <button
                type="button"
                onClick={() => setNoClanTab('create')}
                className={`px-3 py-1.5 text-xs font-bold rounded-[3px] cursor-pointer ${
                  noClanTab === 'create'
                    ? 'bg-[#2d3e52] border-2 border-[#f3e6b3] text-[#f3e6b3]'
                    : 'game-btn'
                }`}
              >
                Create Guild (25,000 Gems)
              </button>
            </div>

            {noClanTab === 'browse' ? (
              <div className="space-y-2.5 flex flex-col min-h-0 flex-1">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search guilds by name, tag, or leader..."
                  className="game-input w-full h-9 px-3 text-sm rounded-[3px]"
                />
                {filteredClans.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-300 font-sans bg-[#14151a] border border-[#282a34] rounded-[3px]">
                    {q
                      ? `No guilds matching "${searchQuery}".`
                      : 'No guilds founded yet. Switch to Create Guild to found the first guild!'}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[48vh] overflow-y-auto pr-1">
                    {filteredClans.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 bg-[#14151a] border border-[#282a34] rounded-[3px] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-1.5 py-0.5 text-[11px] font-mono font-bold rounded-[2px] bg-cyan-900/90 border border-cyan-500/60 text-cyan-200">
                              [{c.tag}]
                            </span>
                            <span className="text-base font-bold text-white truncate">{c.name}</span>
                            <span className="text-xs font-mono tabular-nums text-slate-400">
                              {c.memberCount}/60
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 font-sans mt-0.5 truncate">
                            {c.description}
                          </p>
                          <p className="text-[11px] text-slate-400 font-sans">
                            Leader: <span className={isCreatorMod(c.leader) ? 'rainbow-name font-bold' : ''}>{c.leader}</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy || offlineSandbox || !isAuthenticated || c.memberCount >= 60}
                          onClick={() => runBusy(() => onJoinClan(c.id))}
                          className="px-3.5 h-9 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {c.memberCount >= 60 ? 'Full' : 'Join'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runBusy(() => onCreateClan(newName, newTag, newDesc));
                }}
                className="space-y-3 p-3.5 bg-[#14151a] border border-[#282a34] rounded-[3px]"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-300 font-sans mb-1">
                      Guild Name (3–24 chars)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={24}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. Frost Builders"
                      className="game-input w-full h-10 px-3 text-sm rounded-[3px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 font-sans mb-1">
                      Tag (2–5 chars)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={5}
                      value={newTag}
                      onChange={(e) => setNewTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      placeholder="FROST"
                      className="game-input w-full h-10 px-3 text-sm font-mono uppercase rounded-[3px]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 font-sans mb-1">
                    Guild Motto / Description
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Building epic pixel worlds together!"
                    className="game-input w-full h-10 px-3 text-sm rounded-[3px]"
                  />
                </div>
                <div className="flex items-center justify-between px-3 py-2 rounded-[3px] bg-[#101218] border border-[#282a34] text-xs font-sans">
                  <span className="text-slate-300">
                    Creation Fee: <span className="font-mono font-bold text-amber-300">25,000 Gems</span>
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      (player.gems || 0) >= 25000 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    You have {(player.gems || 0).toLocaleString()} Gems
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={busy || offlineSandbox || !isAuthenticated || (player.gems || 0) < 25000}
                  className="w-full h-10 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white text-sm cursor-pointer disabled:opacity-50"
                >
                  {busy
                    ? 'Creating Guild...'
                    : (player.gems || 0) < 25000
                    ? 'Need 25,000 Gems to Create Guild'
                    : 'Create Guild (25,000 Gems)'}
                </button>
              </form>
            )}
          </div>
        ) : (
          /* In a clan view */
          <div className="flex flex-col gap-3 min-h-0 flex-1">
            {/* Motto Banner */}
            <div className="p-2.5 bg-[#14151a] border border-[#282a34] rounded-[3px] flex items-center justify-between gap-2 flex-wrap">
              {editingDesc ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runBusy(async () => {
                      await onManageClan({ action: 'update_desc', description: descDraft });
                      setEditingDesc(false);
                    });
                  }}
                  className="flex items-center gap-2 flex-1 min-w-[200px]"
                >
                  <input
                    type="text"
                    maxLength={120}
                    value={descDraft}
                    onChange={(e) => setDescDraft(e.target.value)}
                    className="game-input flex-1 h-8 px-2.5 text-xs rounded-[3px]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-2.5 h-8 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingDesc(false)}
                    className="game-btn px-2 h-8 text-xs font-bold rounded-[3px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <p className="text-xs text-slate-200 font-sans italic">"{clan.description}"</p>
                  <div className="flex items-center gap-1.5">
                    {isOfficerOrLeader && (
                      <button
                        type="button"
                        onClick={() => setEditingDesc(true)}
                        className="game-btn px-2 py-1 text-[11px] font-bold rounded-[3px] cursor-pointer"
                      >
                        Edit Motto
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runBusy(() => onLeaveClan())}
                      className="px-2.5 py-1 text-[11px] font-bold rounded-[3px] bg-rose-900/80 hover:bg-rose-800 border border-rose-950 text-rose-100 cursor-pointer"
                    >
                      Leave Guild
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Sub-tabs */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setMemberTab('members')}
                className={`px-3 py-1.5 text-xs font-bold rounded-[3px] cursor-pointer ${
                  memberTab === 'members'
                    ? 'bg-[#2d3e52] border-2 border-[#f3e6b3] text-[#f3e6b3]'
                    : 'game-btn'
                }`}
              >
                Members ({clan.members.length})
              </button>
              <button
                type="button"
                onClick={() => setMemberTab('chat')}
                className={`px-3 py-1.5 text-xs font-bold rounded-[3px] cursor-pointer ${
                  memberTab === 'chat'
                    ? 'bg-cyan-800 border-2 border-cyan-300 text-white'
                    : 'game-btn'
                }`}
              >
                Guild Chat ({clanChatMessages.length})
              </button>
              <button
                type="button"
                onClick={() => setMemberTab('locks')}
                className={`px-3 py-1.5 text-xs font-bold rounded-[3px] cursor-pointer ${
                  memberTab === 'locks'
                    ? 'bg-[#2d3e52] border-2 border-[#f3e6b3] text-[#f3e6b3]'
                    : 'game-btn'
                }`}
              >
                Lock Sharing ({world.name})
              </button>
            </div>

            {memberTab === 'members' && (
              <div className="space-y-1.5 max-h-[44vh] overflow-y-auto pr-1">
                {sortedMembers.map((m) => {
                  const isSelf = m.username.toLowerCase() === lowUser;
                  const canKick =
                    !isSelf &&
                    m.role !== 'leader' &&
                    (isLeader || (myMember?.role === 'officer' && m.role === 'member'));
                  return (
                    <div
                      key={m.username}
                      className="p-2.5 bg-[#14151a] border border-[#282a34] rounded-[3px] flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded-[2px] ${
                            m.role === 'leader'
                              ? 'bg-amber-600/90 text-white'
                              : m.role === 'officer'
                              ? 'bg-cyan-700/90 text-cyan-100'
                              : 'bg-slate-700 text-slate-200'
                          }`}
                        >
                          {m.role}
                        </span>
                        <span
                          className={`text-sm font-bold truncate ${
                            isCreatorMod(m.username) ? 'rainbow-name' : 'text-white'
                          }`}
                        >
                          {m.username}
                          {isSelf ? ' (You)' : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {isLeader && !isSelf && m.role === 'member' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => runBusy(() => onManageClan({ action: 'promote', target: m.username }))}
                            className="game-btn px-2 py-1 text-[11px] font-bold rounded-[3px] cursor-pointer"
                          >
                            Promote
                          </button>
                        )}
                        {isLeader && !isSelf && m.role === 'officer' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => runBusy(() => onManageClan({ action: 'demote', target: m.username }))}
                            className="game-btn px-2 py-1 text-[11px] font-bold rounded-[3px] cursor-pointer"
                          >
                            Demote
                          </button>
                        )}
                        {canKick && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => runBusy(() => onManageClan({ action: 'kick', target: m.username }))}
                            className="px-2 py-1 text-[11px] font-bold rounded-[3px] bg-rose-900/80 hover:bg-rose-800 border border-rose-950 text-rose-100 cursor-pointer"
                          >
                            Kick
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {memberTab === 'chat' && (
              <div className="flex flex-col gap-2 min-h-0 flex-1">
                <div
                  ref={chatScrollRef}
                  className="h-56 overflow-y-auto p-3 bg-[#101218] border border-[#282a34] rounded-[3px] space-y-1.5 text-xs font-sans"
                >
                  {clanChatMessages.length === 0 ? (
                    <p className="text-slate-400 text-center py-8">
                      No guild messages yet. Say hello to [{clan.tag}] — messages deliver live across every world!
                    </p>
                  ) : (
                    clanChatMessages.map((m) => (
                      <div key={m.id} className="text-cyan-200 break-words">
                        {m.sender === 'Clan' || m.sender === 'Guild' ? (
                          <span className="text-amber-300 font-semibold">[Guild] {m.text}</span>
                        ) : (
                          <>
                            <span className="text-slate-400 font-mono text-[10px]">
                              {m.world ? `@${m.world} ` : ''}
                            </span>
                            <span className={isCreatorMod(m.sender) ? 'font-bold rainbow-name' : 'font-bold text-cyan-100'}>
                              {`<${m.sender}>`}
                            </span>{' '}
                            <span className="text-slate-100">{m.text}</span>
                          </>
                        )}
                      </div>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const txt = chatDraft.trim();
                    if (!txt) return;
                    setChatDraft('');
                    void runBusy(() => onSendClanChat(txt));
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    maxLength={220}
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    placeholder={`Message [${clan.tag}] guild... (Tip: /g <msg> in HUD also works)`}
                    className="game-input flex-1 h-9 px-3 text-sm rounded-[3px]"
                  />
                  <button
                    type="submit"
                    disabled={busy || !chatDraft.trim()}
                    className="px-4 h-9 rounded-[3px] bg-cyan-700 hover:bg-cyan-600 border border-cyan-950 font-bold text-white text-xs cursor-pointer disabled:opacity-50"
                  >
                    Send
                  </button>
                </form>
              </div>
            )}

            {memberTab === 'locks' && (
              <div className="space-y-3 p-3.5 bg-[#14151a] border border-[#282a34] rounded-[3px] font-sans text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-sm font-bold text-white">
                      World Lock Access: <span className="text-[#f3e6b3]">{world.name}</span>
                    </div>
                    <p className="text-slate-300 mt-0.5">
                      {!world.owner
                        ? `${world.name} is an open world (no World Lock placed yet).`
                        : worldHasMyClan
                        ? `All [${clan.tag}] members can build, break, and manage locks in ${world.name}!`
                        : `Only ${world.owner}${world.worldAccess?.length ? ` and ${world.worldAccess.length} trusted player(s)` : ''} can edit ${world.name}.`}
                    </p>
                  </div>
                  {isWorldOwner && (
                    <button
                      type="button"
                      onClick={() => onToggleWorldClanAccess(clan.id, !worldHasMyClan)}
                      className={`px-3.5 h-9 rounded-[3px] font-bold text-xs cursor-pointer whitespace-nowrap border ${
                        worldHasMyClan
                          ? 'bg-rose-900/80 hover:bg-rose-800 border-rose-950 text-rose-100'
                          : 'bg-cyan-700 hover:bg-cyan-600 border-cyan-950 text-white'
                      }`}
                    >
                      {worldHasMyClan
                        ? `Revoke [${clan.tag}] World Access`
                        : `Grant [${clan.tag}] Access to ${world.name}`}
                    </button>
                  )}
                </div>

                {myOwnedSmallLocks.length > 0 && (
                  <p className="text-slate-300 pt-2 border-t border-[#282a34]">
                    You also own {myOwnedSmallLocks.length} area lock{myOwnedSmallLocks.length === 1 ? '' : 's'} in{' '}
                    <span className="text-[#f3e6b3] font-semibold">{world.name}</span>. Click any lock with your Wrench to share that specific area with{' '}
                    <span className="text-cyan-200 font-semibold">[{clan.tag}]</span> or any other guild!
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface QuestsModalProps {
  player: PlayerProfile;
  isAuthenticated: boolean;
  onClaimDailyLogin: () => Promise<void>;
  onClaimQuest: (questId: string) => Promise<void>;
  onClaimAllBonus: () => Promise<void>;
  onClose: () => void;
}

export const QuestsModal: React.FC<QuestsModalProps> = ({
  player,
  isAuthenticated,
  onClaimDailyLogin,
  onClaimQuest,
  onClaimAllBonus,
  onClose,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const todayKey = getUtcDateKey();
  const daily = normalizePlayerDailyState(player.daily, todayKey);
  const todaysQuests = generateDailyQuestsForDate(todayKey);
  const alreadyClaimedLoginToday = daily.lastLoginClaimDate === todayKey;
  const targetDayNumber = getNextLoginDayNumber(daily, todayKey);
  const activeDayReward = DAILY_LOGIN_REWARDS[targetDayNumber - 1] || DAILY_LOGIN_REWARDS[0];
  const allQuestsClaimed = todaysQuests.every((q) => daily.claimedQuestIds.includes(q.id));

  const runAction = async (key: string, fn: () => Promise<void>) => {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div className="game-panel w-full max-w-3xl p-5 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-2xl font-bold text-white">Daily Quests &amp; Rewards</h2>
            <p className="text-xs text-slate-300 font-sans">
              Check in every day for streak gifts and finish all 4 daily tasks for a World Lock &amp; Gems!
              <span className="text-slate-400 ml-1.5 font-mono">({todayKey} UTC)</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-[3px] bg-[#14151a] border border-[#282a34] text-xs font-mono font-bold text-emerald-300 tabular-nums">
              {player.gems.toLocaleString()} Gems
            </span>
            <button
              type="button"
              onClick={onClose}
              className="game-btn px-3 py-1 text-sm font-bold rounded-[3px] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {!isAuthenticated && (
          <div className="p-2.5 rounded-[3px] bg-amber-950/70 border border-amber-500/60 text-xs font-sans text-amber-100">
            Playing as Guest — quest progress &amp; login rewards save on this device. Sign in to sync rewards across devices!
          </div>
        )}

        <div className="overflow-y-auto space-y-4 pr-1 flex-1 min-h-0">
          {/* Section 1: 7-Day Daily Login Bonus */}
          <div className="p-3.5 rounded-[3px] bg-[#14151a] border border-[#2d384b] space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-base font-bold text-[#f3e6b3]">
                  Daily Check-In Bonus (Day {targetDayNumber} of 7)
                </h3>
                <p className="text-xs text-slate-300 font-sans">
                  {alreadyClaimedLoginToday
                    ? `Checked in today! Current streak: Day ${daily.loginStreak}/7.`
                    : `Today’s gift: +${activeDayReward.rewardGems} Gems & ${activeDayReward.rewardItems
                        .map((ri) => `${ri.qty}x ${ITEMS[ri.itemId]?.name || ri.itemId}`)
                        .join(', ')}`}
                </p>
              </div>
              <button
                type="button"
                disabled={alreadyClaimedLoginToday || busyKey !== null}
                onClick={() => void runAction('login', onClaimDailyLogin)}
                className={`px-4 h-9 rounded-[3px] text-xs font-bold whitespace-nowrap cursor-pointer border ${
                  alreadyClaimedLoginToday
                    ? 'bg-emerald-950/60 border-emerald-800/70 text-emerald-300 cursor-default'
                    : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-900 text-white'
                }`}
              >
                {busyKey === 'login'
                  ? 'Claiming...'
                  : alreadyClaimedLoginToday
                  ? 'Claimed Today ✓'
                  : `Claim Day ${targetDayNumber} Bonus`}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              {DAILY_LOGIN_REWARDS.map((rew) => {
                const claimedPreviously =
                  alreadyClaimedLoginToday
                    ? rew.day <= daily.loginStreak
                    : rew.day < targetDayNumber;
                const isTodayTarget = rew.day === targetDayNumber && !alreadyClaimedLoginToday;
                const isTodayClaimed = rew.day === targetDayNumber && alreadyClaimedLoginToday;
                const mainItem = rew.rewardItems[0];

                return (
                  <div
                    key={rew.day}
                    className={`p-2 rounded-[3px] border text-center flex flex-col items-center justify-between gap-1 ${
                      isTodayTarget
                        ? 'bg-[#28394f] border-[#f3e6b3]'
                        : isTodayClaimed || claimedPreviously
                        ? 'bg-emerald-950/35 border-emerald-700/60'
                        : 'bg-[#1a1d26] border-[#2c3140]'
                    }`}
                  >
                    <span className="text-[11px] font-bold text-[#f3e6b3]">
                      Day {rew.day}
                      {rew.day === 7 ? ' ★' : ''}
                    </span>
                    <div className="w-8 h-8 rounded-[3px] bg-[#141720] border border-[#343b4a] flex items-center justify-center">
                      {mainItem ? <ItemIcon itemId={mainItem.itemId} size={24} /> : null}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-emerald-300 font-bold">
                      +{rew.rewardGems} Gems
                    </div>
                    <div className="text-[10px] font-sans text-slate-300 leading-tight">
                      {rew.rewardItems
                        .map((ri) => `${ri.qty}x ${ITEMS[ri.itemId]?.name || ri.itemId}`)
                        .join(' + ')}
                    </div>
                    <span className="text-[10px] font-bold text-slate-400">
                      {isTodayClaimed || claimedPreviously
                        ? 'Claimed ✓'
                        : isTodayTarget
                        ? 'Ready!'
                        : 'Upcoming'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 2: Today's 4 Daily Quests */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Today’s Daily Quests</h3>
              <span className="text-xs font-mono tabular-nums text-slate-300">
                {daily.claimedQuestIds.length}/4 Claimed
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {todaysQuests.map((q) => {
                const rawProg =
                  q.kind === 'visit_worlds'
                    ? Math.max(daily.progress.visit_worlds || 0, daily.visitedWorlds.length)
                    : daily.progress[q.kind] || 0;
                const clamped = Math.min(q.target, rawProg);
                const pct = Math.min(100, Math.floor((clamped / q.target) * 100));
                const isDone = clamped >= q.target;
                const isClaimed = daily.claimedQuestIds.includes(q.id);

                return (
                  <div
                    key={q.id}
                    className={`p-3 rounded-[3px] border flex flex-col justify-between gap-2.5 ${
                      isClaimed
                        ? 'bg-emerald-950/30 border-emerald-800/60'
                        : isDone
                        ? 'bg-[#253447] border-[#f3e6b3]'
                        : 'bg-[#14151a] border-[#282a34]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white">{q.title}</span>
                        <span className="text-xs font-mono tabular-nums font-bold text-[#f3e6b3]">
                          {clamped}/{q.target}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 font-sans">{q.description}</p>
                      <div className="w-full h-2 rounded-[2px] bg-[#0e1015] border border-[#2a2f3d] overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            isDone ? 'bg-emerald-500' : 'bg-sky-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#282a34]/80">
                      <div className="flex items-center gap-1.5 flex-wrap text-xs font-sans">
                        <span className="font-mono font-bold text-emerald-300">+{q.rewardGems} Gems</span>
                        {q.rewardItems.map((ri) => (
                          <span
                            key={ri.itemId}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#1b2230] border border-[#343b4a] text-[11px] text-slate-100"
                          >
                            <ItemIcon itemId={ri.itemId} size={14} />
                            {ri.qty}x {ITEMS[ri.itemId]?.name || ri.itemId}
                          </span>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={!isDone || isClaimed || busyKey !== null}
                        onClick={() => void runAction(q.id, () => onClaimQuest(q.id))}
                        className={`px-3 h-8 rounded-[3px] text-xs font-bold shrink-0 cursor-pointer border ${
                          isClaimed
                            ? 'bg-emerald-950/70 border-emerald-800 text-emerald-300 cursor-default'
                            : isDone
                            ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-900 text-white'
                            : 'game-btn opacity-55 cursor-not-allowed'
                        }`}
                      >
                        {busyKey === q.id
                          ? '...'
                          : isClaimed
                          ? 'Claimed ✓'
                          : isDone
                          ? 'Claim'
                          : `${pct}%`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 3: Daily Master Chest Bonus */}
          <div
            className={`p-3.5 rounded-[3px] border flex items-center justify-between gap-3 flex-wrap ${
              daily.allBonusClaimed
                ? 'bg-emerald-950/35 border-emerald-800'
                : allQuestsClaimed
                ? 'bg-[#2e2612] border-[#f3e6b3]'
                : 'bg-[#14151a] border-[#282a34]'
            }`}
          >
            <div className="space-y-1">
              <div className="text-base font-bold text-[#f3e6b3]">
                {ALL_QUESTS_BONUS_REWARD.title}
              </div>
              <p className="text-xs text-slate-300 font-sans">
                {ALL_QUESTS_BONUS_REWARD.description}
              </p>
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="font-mono font-bold text-emerald-300">
                  +{ALL_QUESTS_BONUS_REWARD.rewardGems} Gems
                </span>
                {ALL_QUESTS_BONUS_REWARD.rewardItems.map((ri) => (
                  <span
                    key={ri.itemId}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#1b2230] border border-[#343b4a] text-[11px] text-slate-100"
                  >
                    <ItemIcon itemId={ri.itemId} size={14} />
                    {ri.qty}x {ITEMS[ri.itemId]?.name || ri.itemId}
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={!allQuestsClaimed || daily.allBonusClaimed || busyKey !== null}
              onClick={() => void runAction('all_bonus', onClaimAllBonus)}
              className={`px-4 h-10 rounded-[3px] text-xs font-bold whitespace-nowrap cursor-pointer border ${
                daily.allBonusClaimed
                  ? 'bg-emerald-950/70 border-emerald-800 text-emerald-300 cursor-default'
                  : allQuestsClaimed
                  ? 'bg-amber-600 hover:bg-amber-500 border-amber-900 text-white'
                  : 'game-btn opacity-55 cursor-not-allowed'
              }`}
            >
              {busyKey === 'all_bonus'
                ? 'Opening...'
                : daily.allBonusClaimed
                ? 'Chest Opened ✓'
                : allQuestsClaimed
                ? 'Open Master Chest!'
                : `Claim All 4 Quests (${daily.claimedQuestIds.length}/4)`}
            </button>
          </div>
        </div>

        <div className="text-[11px] text-slate-400 font-sans text-center">
          Shortcuts: <span className="text-slate-200 font-mono">/quests</span> ·{' '}
          <span className="text-slate-200 font-mono">/daily</span> ·{' '}
          <span className="text-slate-200 font-mono">/help</span>
        </div>
      </div>
    </div>
  );
};

interface TradeModalProps {
  trade: TradeSessionState;
  player: PlayerProfile;
  onUpdateOffer: (items: Record<string, number>, gems: number) => Promise<void> | void;
  onConfirmTrade: () => Promise<void> | void;
  onCancelTrade: () => Promise<void> | void;
}

export const TradeModal: React.FC<TradeModalProps> = ({
  trade,
  player,
  onUpdateOffer,
  onConfirmTrade,
  onCancelTrade,
}) => {
  const isSideA = trade.a.username.toLowerCase() === player.username.toLowerCase();
  const myOffer = isSideA ? trade.a : trade.b;
  const partnerOffer = isSideA ? trade.b : trade.a;

  const [gemsDraft, setGemsDraft] = useState<string>(String(myOffer.gems || 0));
  const [selectedAddItem, setSelectedAddItem] = useState<string>('');
  const [addQty, setAddQty] = useState<number>(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setGemsDraft(String(myOffer.gems || 0));
  }, [myOffer.gems]);

  const tradableInventory = Object.entries(player.inventory)
    .filter(([id, qty]) => id !== 'fist' && id !== 'wrench' && qty > 0 && ITEMS[id])
    .sort((a, b) => (ITEMS[a[0]]?.name || a[0]).localeCompare(ITEMS[b[0]]?.name || b[0]));

  useEffect(() => {
    if (!selectedAddItem && tradableInventory.length > 0) {
      setSelectedAddItem(tradableInventory[0][0]);
    }
  }, [selectedAddItem, tradableInventory]);

  const pushOffer = async (nextItems: Record<string, number>, nextGems: number) => {
    setBusy(true);
    try {
      await onUpdateOffer(nextItems, Math.max(0, Math.min(player.gems, Math.floor(nextGems))));
    } finally {
      setBusy(false);
    }
  };

  const handleAddSelected = async () => {
    if (!selectedAddItem) return;
    const owned = player.inventory[selectedAddItem] || 0;
    if (owned <= 0) return;
    const current = myOffer.items[selectedAddItem] || 0;
    const nextQty = Math.min(owned, current + Math.max(1, Math.floor(addQty || 1)));
    const nextItems = { ...myOffer.items, [selectedAddItem]: nextQty };
    await pushOffer(nextItems, Number(gemsDraft) || 0);
  };

  const handleRemoveItem = async (itemId: string) => {
    const nextItems = { ...myOffer.items };
    delete nextItems[itemId];
    await pushOffer(nextItems, Number(gemsDraft) || 0);
  };

  const handleApplyGems = async () => {
    const val = Math.max(0, Math.min(player.gems, Math.floor(Number(gemsDraft) || 0)));
    setGemsDraft(String(val));
    await pushOffer(myOffer.items, val);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="game-panel w-full max-w-3xl p-5 flex flex-col gap-4 max-h-[90vh]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#f3e6b3]">
              Live Trade · {myOffer.username} ⇄ {partnerOffer.username}
            </h2>
            <p className="text-xs text-slate-300 font-sans">
              Modifying items or gems resets both confirmations so every trade stays safe.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onCancelTrade()}
            className="px-3 py-1.5 text-xs font-bold rounded-[3px] bg-rose-900/90 hover:bg-rose-800 border border-rose-950 text-rose-100 cursor-pointer shrink-0"
          >
            Cancel Trade
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 overflow-y-auto pr-1">
          {/* Left Side: Your Offer */}
          <div className="p-3.5 bg-[#14151a] border border-[#343b4a] rounded-[3px] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-emerald-300">
                Your Offer ({myOffer.username})
              </span>
              <span
                className={`text-xs font-mono font-bold ${
                  myOffer.confirmed ? 'text-emerald-300' : 'text-slate-400'
                }`}
              >
                {myOffer.confirmed ? 'Confirmed ✓' : 'Editing'}
              </span>
            </div>

            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {Object.entries(myOffer.items).length === 0 ? (
                <div className="text-xs text-slate-500 font-sans py-3 text-center border border-dashed border-[#2b3242] rounded-[2px]">
                  No items offered yet. Pick from your inventory below.
                </div>
              ) : (
                Object.entries(myOffer.items).map(([itemId, qty]) => (
                  <div
                    key={itemId}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#1b2230] border border-[#343b4a] rounded-[2px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ItemIcon itemId={itemId} size={22} />
                      <span className="text-xs font-semibold text-white truncate">
                        {ITEMS[itemId]?.name || itemId}
                      </span>
                      <span className="text-xs font-mono font-bold text-[#f3e6b3] tabular-nums">
                        x{qty}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemoveItem(itemId)}
                      className="px-2 py-0.5 text-[11px] font-bold rounded-[2px] bg-rose-950 hover:bg-rose-800 border border-rose-800 text-rose-200 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Add Item Picker */}
            <div className="pt-2 border-t border-[#282d38] space-y-2">
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedAddItem}
                  onChange={(e) => setSelectedAddItem(e.target.value)}
                  className="flex-1 h-8 px-2 bg-[#0f131b] border border-[#343b4a] rounded-[2px] text-xs font-sans text-white min-w-0"
                >
                  {tradableInventory.length === 0 ? (
                    <option value="">No items available</option>
                  ) : (
                    tradableInventory.map(([id, qty]) => (
                      <option key={id} value={id}>
                        {ITEMS[id]?.name || id} (own {qty})
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, player.inventory[selectedAddItem] || 1)}
                  value={addQty}
                  onChange={(e) => setAddQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 h-8 px-2 bg-[#0f131b] border border-[#343b4a] rounded-[2px] text-xs font-mono tabular-nums text-white"
                />
                <button
                  type="button"
                  disabled={busy || !selectedAddItem || tradableInventory.length === 0}
                  onClick={() => void handleAddSelected()}
                  className="game-btn h-8 px-3 rounded-[2px] text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  + Offer
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs font-sans text-emerald-300 font-semibold shrink-0">
                  Gems:
                </span>
                <input
                  type="number"
                  min={0}
                  max={player.gems}
                  value={gemsDraft}
                  onChange={(e) => setGemsDraft(e.target.value)}
                  className="flex-1 h-8 px-2 bg-[#0f131b] border border-[#343b4a] rounded-[2px] text-xs font-mono tabular-nums text-emerald-300"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleApplyGems()}
                  className="game-btn h-8 px-3 rounded-[2px] text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Set Gems
                </button>
              </div>
              <div className="text-[11px] text-slate-400 font-sans">
                Your balance:{' '}
                <span className="font-mono font-bold text-emerald-300 tabular-nums">
                  {player.gems.toLocaleString()}
                </span>{' '}
                Gems
              </div>
            </div>
          </div>

          {/* Right Side: Partner's Offer */}
          <div className="p-3.5 bg-[#14151a] border border-[#343b4a] rounded-[3px] flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-sky-300">
                  {partnerOffer.username}&apos;s Offer
                </span>
                <span
                  className={`text-xs font-mono font-bold ${
                    partnerOffer.confirmed ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {partnerOffer.confirmed ? 'Confirmed ✓' : 'Waiting...'}
                </span>
              </div>

              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {Object.entries(partnerOffer.items).length === 0 ? (
                  <div className="text-xs text-slate-500 font-sans py-3 text-center border border-dashed border-[#2b3242] rounded-[2px]">
                    {partnerOffer.username} hasn&apos;t added items yet.
                  </div>
                ) : (
                  Object.entries(partnerOffer.items).map(([itemId, qty]) => (
                    <div
                      key={itemId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#1b2230] border border-[#343b4a] rounded-[2px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ItemIcon itemId={itemId} size={22} />
                        <span className="text-xs font-semibold text-white truncate">
                          {ITEMS[itemId]?.name || itemId}
                        </span>
                      </div>
                      <span className="text-xs font-mono font-bold text-sky-200 tabular-nums">
                        x{qty}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="p-2.5 bg-[#1b2230] border border-[#343b4a] rounded-[2px] flex items-center justify-between">
              <span className="text-xs text-slate-300 font-sans">Offered Gems</span>
              <span className="text-sm font-mono font-bold text-emerald-300 tabular-nums">
                {partnerOffer.gems.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#282d38]">
          <div className="text-xs text-slate-300 font-sans">
            {myOffer.confirmed && !partnerOffer.confirmed
              ? `Waiting for ${partnerOffer.username} to confirm...`
              : partnerOffer.confirmed && !myOffer.confirmed
              ? `${partnerOffer.username} confirmed! Click Accept Trade to swap.`
              : 'Add your items or gems, then both players confirm.'}
          </div>
          <button
            type="button"
            disabled={busy || myOffer.confirmed}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirmTrade();
              } finally {
                setBusy(false);
              }
            }}
            className={`px-5 h-10 rounded-[3px] text-sm font-bold border-2 cursor-pointer whitespace-nowrap ${
              myOffer.confirmed
                ? 'bg-emerald-950 border-emerald-700 text-emerald-300 cursor-default'
                : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-900 text-white'
            }`}
          >
            {myOffer.confirmed ? 'Confirmed ✓' : 'Accept Trade'}
          </button>
        </div>
      </div>
    </div>
  );
};



