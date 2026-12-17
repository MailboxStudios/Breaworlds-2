import React, { useEffect, useRef } from 'react';
import { drawPixelCharacter } from '../game/characterSprite';
import { drawBackWearable, drawHeadAndToolWearables } from '../game/wearableRenderer';

interface CharacterPreviewProps {
  skinColor?: string | null;
  wearables?: {
    hat: string | null;
    wings: string | null;
    tool: string | null;
  };
  size?: number;
  className?: string;
}

export const CharacterPreview: React.FC<CharacterPreviewProps> = ({
  skinColor,
  wearables,
  size = 84,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);

    const safeWearables = {
      hat: wearables?.hat ?? null,
      wings: wearables?.wings ?? null,
      tool: wearables?.tool ?? null,
    };

    const scale = size / 50;
    ctx.save();
    ctx.translate(size * 0.5, size * 0.88);
    ctx.scale(scale, scale);

    drawBackWearable(ctx, safeWearables.wings, 1, 0);

    drawPixelCharacter(ctx, {
      skinColor,
      facing: 1,
      scale: 1.125,
    });

    drawHeadAndToolWearables(ctx, safeWearables, 1, 0);

    ctx.restore();
  }, [skinColor, size, wearables]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
      className={`block shrink-0 ${className}`}
      aria-label="Character preview"
    />
  );
};
