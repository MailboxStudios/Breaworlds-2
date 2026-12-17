import React, { useState } from 'react';
import { CharacterPreview } from './CharacterPreview';
import { normalizeSkinColor, SKIN_COLOR_OPTIONS } from '../game/skinColors';

interface SkinColorModalProps {
  currentColor?: string | null;
  wearables?: {
    hat: string | null;
    wings: string | null;
    tool: string | null;
  };
  onSaveColor: (hex: string) => void;
  onClose: () => void;
}

export const SkinColorModal: React.FC<SkinColorModalProps> = ({
  currentColor,
  wearables,
  onSaveColor,
  onClose,
}) => {
  const [selectedColor, setSelectedColor] = useState<string>(normalizeSkinColor(currentColor));
  const matchedPreset = SKIN_COLOR_OPTIONS.find((opt) => opt.hex === selectedColor);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="game-panel w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold text-white">Change Skin Color</h2>
            <p className="text-xs text-slate-300 font-sans">
              Pick your character skin tone — updates live with no reset.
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

        {/* Live Pixel Character Preview */}
        <div className="p-3.5 bg-[#14151a] border border-[#282a34] rounded-[3px] flex items-center gap-4">
          <div className="w-24 h-24 rounded-[3px] bg-gradient-to-b from-[#1e3557] to-[#2e5280] border border-[#3d4d68] flex items-center justify-center shrink-0">
            <CharacterPreview skinColor={selectedColor} wearables={wearables} size={88} />
          </div>
          <div className="space-y-1.5 min-w-0">
            <div className="text-xs font-sans text-slate-400">Selected Color</div>
            <div className="text-base font-bold text-[#f3e6b3] truncate">
              {matchedPreset ? matchedPreset.name : 'Custom Tone'}
            </div>
            <div className="flex items-center gap-2">
              <span
                className="w-5 h-5 rounded-[2px] border border-white/40 inline-block shrink-0"
                style={{ backgroundColor: selectedColor }}
              />
              <span className="text-xs font-mono text-slate-200 uppercase">{selectedColor}</span>
            </div>
          </div>
        </div>

        {/* Preset Swatches */}
        <div className="space-y-2">
          <p className="text-xs font-sans text-slate-300 font-semibold">Preset Skin Colors</p>
          <div className="grid grid-cols-4 gap-2">
            {SKIN_COLOR_OPTIONS.map((opt) => {
              const active = opt.hex === selectedColor;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedColor(opt.hex)}
                  title={opt.name}
                  className={`p-1.5 rounded-[3px] border text-left cursor-pointer transition-colors flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#2d3e52] border-2 border-[#f3e6b3] text-[#f3e6b3]'
                      : 'bg-[#14151a] border-[#282a34] hover:border-[#4f6b8c] text-slate-200'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-[2px] border border-black/60 shrink-0"
                    style={{ backgroundColor: opt.hex }}
                  />
                  <span className="text-[11px] font-sans font-semibold truncate">{opt.name.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Hex Picker */}
        <div className="flex items-center justify-between gap-3 p-2.5 bg-[#14151a] border border-[#282a34] rounded-[3px]">
          <label htmlFor="custom-skin-picker" className="text-xs font-sans text-slate-300 font-semibold">
            Custom Skin Color
          </label>
          <div className="flex items-center gap-2">
            <input
              id="custom-skin-picker"
              type="color"
              value={selectedColor}
              onChange={(e) => setSelectedColor(normalizeSkinColor(e.target.value))}
              className="w-9 h-8 rounded-[3px] border border-[#3d3e47] bg-transparent cursor-pointer"
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              onSaveColor(selectedColor);
              onClose();
            }}
            className="flex-1 h-11 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-900 font-bold text-white cursor-pointer"
          >
            Save Color
          </button>
          <button
            type="button"
            onClick={onClose}
            className="game-btn px-4 h-11 rounded-[3px] font-bold cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
