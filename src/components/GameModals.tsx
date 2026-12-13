import React, { useState } from 'react';
import { ITEMS, SHOP_PRODUCTS, SPLICING_RECIPES, ShopCategory } from '../game/items';
import { isCreatorMod, PlayerProfile, VendingCurrency, WorldData, WorldSummary, WrenchTarget } from '../game/types';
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
            placeholder="Enter world name (e.g. MYWORLD)"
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
          <p className="text-xs text-slate-300 font-sans">Active Worlds</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
            {worlds.map((w) => {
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
                    <div className="text-base font-bold text-white">{w.name}</div>
                    <div className="text-xs text-slate-300 font-sans tabular-nums">
                      {w.theme} · {w.owner ? `Locked by ${w.owner}` : 'Open to claim'} · {w.onlineCount || 0} online
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#f3e6b3] whitespace-nowrap">
                    {active ? 'Here' : 'Visit'}
                  </span>
                </button>
              );
            })}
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
  const visibleProducts =
    category === 'all' ? SHOP_PRODUCTS : SHOP_PRODUCTS.filter((p) => p.category === category);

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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[58vh] overflow-y-auto pr-1">
          {visibleProducts.map((prod) => {
            const ownedWearable =
              prod.wearableId && (player.inventory[prod.wearableId] || 0) > 0;
            const isEquipped =
              prod.wearableSlot &&
              prod.wearableId &&
              player.wearables[prod.wearableSlot] === prod.wearableId;
            const canAfford = player.gems >= prod.price;
            const previewItem = ITEMS[prod.wearableId || Object.keys(prod.rewardItems)[0]];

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
                    <div
                      className="w-11 h-11 rounded-[3px] border border-[#3d3e47] shrink-0 flex items-center justify-center text-xs font-bold text-slate-950"
                      style={{
                        backgroundColor: previewItem?.color || '#38bdf8',
                      }}
                    >
                      {previewItem?.wingStyle === 'jetpack'
                        ? 'JP'
                        : previewItem?.wingStyle === 'wings'
                        ? 'WG'
                        : previewItem?.category === 'lock'
                        ? 'LK'
                        : previewItem?.category === 'vending'
                        ? 'VM'
                        : ''}
                    </div>
                  )}
                  <div>
                    <div className="text-base font-bold text-white">{prod.name}</div>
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
                    {canAfford ? `Buy · ${prod.price} Gems` : `Need ${prod.price} Gems`}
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
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-white">Seed Splicing Guide</h2>
            <p className="text-xs text-slate-300 font-sans">
              Plant a seed on open ground, then plant a second compatible seed directly on top of it to splice!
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

        <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
          {SPLICING_RECIPES.map((r) => {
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
  onToggleSound: () => void;
  onResume: () => void;
  onRespawn: () => void;
  onSwitchWorld: () => void;
  onExitPortal: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  worldName,
  soundEnabled,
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
        <button
          type="button"
          onClick={onToggleSound}
          className="game-btn w-full h-10 rounded-[3px] font-bold cursor-pointer"
        >
          {soundEnabled ? 'Sound: ON' : 'Sound: OFF'}
        </button>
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
  onUpdateWorldSettings: (updater: (prev: WorldData) => WorldData) => void;
  onWhisperPlayer: (username: string) => void;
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
  onClose: () => void;
}

export const WrenchModal: React.FC<WrenchModalProps> = ({
  target,
  world,
  player,
  onUpdateWorldSettings,
  onWhisperPlayer,
  onQuickCommand,
  onConfigureVending,
  onBuyVending,
  onSaveSign,
  onClose,
}) => {
  const currentUsername = player.username;
  const currentGems = player.gems;
  const ownedWorldLocks = player.inventory.world_lock || 0;
  const ownedTitaniumLocks = player.inventory.titanium_lock || 0;
  const isViewerMod =
    currentUsername.toLowerCase() === 'mailbox' || currentUsername.toLowerCase() === 'bitdawn';
  const [accessInput, setAccessInput] = useState('');
  const [showVendingTab, setShowVendingTab] = useState(target.kind === 'vending');
  const [buyQty, setBuyQty] = useState(1);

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
    const isFounder =
      target.username.toLowerCase() === 'mailbox' || target.username.toLowerCase() === 'bitdawn';
    const hatName = target.wearables.hat ? ITEMS[target.wearables.hat]?.name : 'None';
    const wingsName = target.wearables.wings ? ITEMS[target.wearables.wings]?.name : 'None';
    const toolName = target.wearables.tool ? ITEMS[target.wearables.tool]?.name : 'None';

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
        <div className="game-panel w-full max-w-md p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className={isFounder ? 'text-2xl font-bold rainbow-name' : 'text-2xl font-bold text-white'}>
                {target.username}
              </h2>
              <p className="text-xs text-[#f3e6b3] font-sans">
                {isFounder ? 'Creator · Studio Mod' : 'Breaworlds 2 Builder'} ·{' '}
                {world.owner &&
                world.owner.toLowerCase() === target.username.toLowerCase() &&
                (!world.invisibleLock || target.isSelf || isViewerMod)
                  ? `Owner of ${world.name}`
                  : `Visiting ${world.name}`}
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

          {!target.isSelf && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onWhisperPlayer(target.username);
                }}
                className="w-full h-10 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white cursor-pointer"
              >
                Whisper {target.username}
              </button>
              {!isFounder && (
                <div className="flex flex-wrap gap-1.5">
                  {(isViewerMod ||
                    (world.owner &&
                      (world.owner.toLowerCase() === currentUsername.toLowerCase() ||
                        (world.worldAccess || []).some((n) => n.toLowerCase() === currentUsername.toLowerCase())))) && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onQuickCommand(`/kick ${target.username}`);
                      }}
                      className="game-btn flex-1 h-9 px-3 rounded-[3px] text-xs font-bold cursor-pointer"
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
                        className="game-btn flex-1 h-9 px-3 rounded-[3px] text-xs font-bold cursor-pointer"
                      >
                        Zap (/kill)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onQuickCommand(`/mute ${target.username} 10`);
                        }}
                        className="game-btn flex-1 h-9 px-3 rounded-[3px] text-xs font-bold cursor-pointer"
                      >
                        Mute 10m
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onQuickCommand(`/ban ${target.username}`);
                        }}
                        className="px-3 h-9 rounded-[3px] bg-rose-900/90 hover:bg-rose-800 border border-rose-950 text-xs font-bold text-rose-100 cursor-pointer"
                      >
                        Ban
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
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
    const isVendOwnerMod = owner.toLowerCase() === 'mailbox' || owner.toLowerCase() === 'bitdawn';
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
      (world.worldAccess || []).some((n) => n.toLowerCase() === lowUser);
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

    const themes: Array<WorldData['theme']> = ['winter', 'meadow', 'cavern', 'sky'];

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
        <div className="game-panel w-full max-w-md p-5 space-y-4">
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
                    Only you can break or build here right now.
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
              {accessList.some((n) => n.toLowerCase() === lowUser)
                ? ' You have builder access!'
                : ' Ask the owner to add your username with their Wrench.'}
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
  onClose: () => void;
}

export const BackpackModal: React.FC<BackpackModalProps> = ({
  player,
  selectedItemId,
  onSelectItem,
  onToggleWearable,
  onOpenItemAction,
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
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-white">Backpack</h2>
            <p className="text-xs text-slate-300 font-sans">
              Equip wings, jetpacks &amp; hats, hold items in your hand, or drop and trash extras.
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
                    <span
                      className={`w-6 h-6 shrink-0 border border-black/60 ${
                        item.category === 'seed' ? 'rounded-full' : 'rounded-[2px]'
                      }`}
                      style={{ backgroundColor: item.color }}
                    />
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

