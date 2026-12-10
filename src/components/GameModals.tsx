import React, { useState } from 'react';
import { ITEMS, SHOP_PRODUCTS, SPLICING_RECIPES } from '../game/items';
import { PlayerProfile, WorldData, WorldSummary, WrenchTarget } from '../game/types';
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

export const ShopModal: React.FC<ShopModalProps> = ({
  player,
  onBuyProduct,
  onToggleWearable,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-white">Bitdawn Shop</h2>
            <p className="text-sm text-emerald-300 font-semibold tabular-nums">
              Balance: {player.gems} Gems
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto pr-1">
          {SHOP_PRODUCTS.map((prod) => {
            const ownedWearable =
              prod.wearableId && (player.inventory[prod.wearableId] || 0) > 0;
            const isEquipped =
              prod.wearableSlot &&
              prod.wearableId &&
              player.wearables[prod.wearableSlot] === prod.wearableId;
            const canAfford = player.gems >= prod.price;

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
                      className="w-11 h-11 rounded-[3px] border border-[#3d3e47] shrink-0"
                      style={{
                        backgroundColor:
                          ITEMS[prod.wearableId || Object.keys(prod.rewardItems)[0]]?.color ||
                          '#38bdf8',
                      }}
                    />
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
  currentUsername: string;
  currentGems: number;
  onUpdateWorldSettings: (updater: (prev: WorldData) => WorldData) => void;
  onWhisperPlayer: (username: string) => void;
  onClose: () => void;
}

export const WrenchModal: React.FC<WrenchModalProps> = ({
  target,
  world,
  currentUsername,
  currentGems,
  onUpdateWorldSettings,
  onWhisperPlayer,
  onClose,
}) => {
  const [accessInput, setAccessInput] = useState('');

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
              <h2 className="text-2xl font-bold text-white">{target.username}</h2>
              <p className="text-xs text-[#f3e6b3] font-sans">
                {isFounder ? 'Studio Founder' : 'Breaworlds Builder'} ·{' '}
                {world.owner === target.username ? `Owner of ${world.name}` : `Visiting ${world.name}`}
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
              <span className="text-slate-400">Wings</span>
              <span className="text-slate-100 font-semibold">{wingsName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Tool</span>
              <span className="text-slate-100 font-semibold">{toolName}</span>
            </div>
            {target.isSelf && (
              <div className="flex justify-between pt-1 border-t border-[#282a34]">
                <span className="text-slate-400">Gems</span>
                <span className="text-emerald-300 font-mono font-bold tabular-nums">{currentGems}</span>
              </div>
            )}
          </div>

          {!target.isSelf && (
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
          )}
        </div>
      </div>
    );
  }

  if (target.kind === 'world_lock' || target.kind === 'small_lock') {
    const isWorldLock = target.kind === 'world_lock';
    const isOwner = target.owner === currentUsername;
    const accessList = isWorldLock
      ? world.worldAccess || []
      : world.smallLocks.find((l) => l.x === target.tx && l.y === target.ty)?.access || [];

    const handleAddAccess = (e: React.FormEvent) => {
      e.preventDefault();
      const name = accessInput.trim();
      if (!name || name === currentUsername || accessList.includes(name)) return;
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
              <h2 className="text-2xl font-bold text-white">
                {isWorldLock ? 'World Lock' : 'Small Lock'}
              </h2>
              <p className="text-xs text-[#f3e6b3] font-sans">
                {target.owner ? `Owned by ${target.owner}` : 'Unclaimed'} ·{' '}
                {isWorldLock ? 'Protects Entire World' : 'Protects 9x9 Area'}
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
              {accessList.includes(currentUsername)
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
  const entries = Object.entries(player.inventory)
    .filter(([id, count]) => id !== 'fist' && id !== 'wrench' && count > 0 && ITEMS[id])
    .sort(([a], [b]) => ITEMS[a].name.localeCompare(ITEMS[b].name));

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div className="game-panel w-full max-w-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-white">Backpack</h2>
            <p className="text-xs text-slate-300 font-sans">
              Equip wearables, hold items in your hand, or drop and trash extras.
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

        {entries.length === 0 ? (
          <p className="text-sm text-slate-300 font-sans py-6 text-center">
            Your backpack has no extra blocks or seeds yet. Break blocks or visit the Shop!
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto pr-1">
            {entries.map(([id, count]) => {
              const item = ITEMS[id];
              const isSelected = selectedItemId === id;
              const wearableSlot =
                id === 'winter_crown'
                  ? 'hat'
                  : id === 'frost_wings'
                  ? 'wings'
                  : id === 'golden_pickaxe'
                  ? 'tool'
                  : null;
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
                        className="game-btn px-2.5 py-1 text-xs font-bold rounded-[3px] cursor-pointer"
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

