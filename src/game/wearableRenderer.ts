import { ITEMS } from './items';
import { getTileCanvas } from './tileRenderer';

export interface WearableLoadout {
  hat: string | null;
  wings: string | null;
  tool: string | null;
}

function px(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

/**
 * Draws wings or jetpacks behind the 32x32 (scaled 1.125x) character sprite.
 * Origin is foot-center (0, 0), positive Y down, facing +1 right / -1 left.
 */
export function drawBackWearable(
  ctx: CanvasRenderingContext2D,
  wingsId: string | null,
  facing: 1 | -1,
  timeMs = 0,
): void {
  if (!wingsId) return;
  const wItem = ITEMS[wingsId];
  if (!wItem) return;

  ctx.save();
  ctx.scale(facing, 1);

  if (wItem.wingStyle === 'jetpack') {
    // Pixel-art jetpack housing behind shoulder/back (-17 to -6, y -26 to -9)
    px(ctx, -17, -26, 10, 17, '#0f172a'); // dark crisp outline
    px(ctx, -16, -25, 8, 15, wItem.color);
    px(ctx, -16, -25, 3, 14, 'rgba(255,255,255,0.22)'); // left rim sheen
    px(ctx, -10, -24, 2, 13, 'rgba(0,0,0,0.24)'); // inner shadow
    // Nozzle bell & glowing stripe
    px(ctx, -16, -21, 8, 4, wItem.accentColor);
    px(ctx, -15, -20, 2, 2, '#ffffff');
    px(ctx, -15, -10, 6, 3, '#334155');
    px(ctx, -14, -10, 2, 2, '#64748b');

    // Animated pixel thruster flame
    const flameStep = Math.floor(timeMs / 70) % 3;
    const flameLen = 4 + flameStep * 2;
    const outerFlame =
      wItem.id === 'neon_jetpack'
        ? '#ec4899'
        : wItem.id === 'quantum_jetpack'
          ? '#6366f1'
          : '#f97316';
    const innerFlame =
      wItem.id === 'neon_jetpack' || wItem.id === 'quantum_jetpack'
        ? '#22d3ee'
        : '#fef08a';
    px(ctx, -15, -7, 6, flameLen, outerFlame);
    px(ctx, -14, -7, 4, Math.max(2, flameLen - 2), innerFlame);
    px(ctx, -13, -7, 2, 2, '#ffffff');
  } else {
    // Pixel-art layered wings with dark outline & feather/membrane detail
    const flap = Math.round(Math.sin(timeMs * 0.011) * 2.5);
    ctx.translate(0, flap);

    // Outer wing silhouette outline
    px(ctx, -24, -33, 6, 5, '#0f172a');
    px(ctx, -21, -30, 8, 7, '#0f172a');
    px(ctx, -17, -26, 11, 10, '#0f172a');
    px(ctx, -19, -20, 8, 6, '#0f172a');

    // Wing primary body
    px(ctx, -23, -32, 5, 4, wItem.color);
    px(ctx, -20, -29, 8, 6, wItem.color);
    px(ctx, -16, -25, 10, 8, wItem.color);
    px(ctx, -18, -19, 7, 4, wItem.color);

    // Wing top highlight edge
    px(ctx, -23, -32, 4, 1.5, 'rgba(255,255,255,0.45)');
    px(ctx, -19, -29, 5, 1.5, 'rgba(255,255,255,0.35)');

    // Inner feather / rib accent
    px(ctx, -18, -26, 6, 3, wItem.accentColor);
    px(ctx, -14, -22, 6, 4, wItem.accentColor);
    px(ctx, -16, -18, 4, 2, wItem.accentColor);
  }

  ctx.restore();
}

/**
 * Draws hats and tools over the 32x32 (scaled 1.125x) character sprite.
 */
export function drawHeadAndToolWearables(
  ctx: CanvasRenderingContext2D,
  wearables: WearableLoadout,
  facing: 1 | -1,
  punchExtend = 0,
): void {
  if (wearables.hat && ITEMS[wearables.hat]) {
    const hItem = ITEMS[wearables.hat];
    ctx.save();
    ctx.scale(facing, 1);

    if (hItem.id === 'winter_crown' || hItem.id === 'crown_gold') {
      // Dark outline + base band
      px(ctx, -11, -39, 22, 6, '#0f172a');
      px(ctx, -11, -44, 4, 6, '#0f172a');
      px(ctx, -2, -46, 5, 8, '#0f172a');
      px(ctx, 7, -44, 4, 6, '#0f172a');
      // Gold/Frost fill
      px(ctx, -10, -38, 20, 4, hItem.color);
      px(ctx, -10, -43, 3, 5, hItem.color);
      px(ctx, -1, -45, 3, 7, hItem.color);
      px(ctx, 8, -43, 2, 5, hItem.color);
      // Top bevel highlight
      px(ctx, -10, -38, 20, 1, 'rgba(255,255,255,0.5)');
      // Center jewel & side accents
      px(ctx, -1, -38, 3, 3, hItem.accentColor);
      px(ctx, -7, -37, 2, 2, hItem.accentColor);
      px(ctx, 6, -37, 2, 2, hItem.accentColor);
      px(ctx, 0, -38, 1, 1, '#ffffff');
    } else if (hItem.id === 'top_hat') {
      px(ctx, -13, -38, 26, 4, '#0f172a');
      px(ctx, -9, -49, 18, 12, '#0f172a');
      px(ctx, -12, -37, 24, 2, hItem.color);
      px(ctx, -8, -48, 16, 10, hItem.color);
      // Specular sheen + golden ribbon band
      px(ctx, -7, -47, 3, 7, 'rgba(255,255,255,0.16)');
      px(ctx, -8, -40, 16, 2.5, hItem.accentColor);
      px(ctx, 2, -40, 3, 2.5, '#fef9c3');
    } else if (hItem.id === 'wizard_hat') {
      // Wide brim
      px(ctx, -14, -37, 28, 4, '#0f172a');
      px(ctx, -13, -36, 26, 2, hItem.color);
      // Stepped arcane cone
      px(ctx, -9, -41, 18, 5, '#0f172a');
      px(ctx, -7, -45, 14, 5, '#0f172a');
      px(ctx, -4, -50, 9, 6, '#0f172a');
      px(ctx, -1, -53, 5, 4, '#0f172a');

      px(ctx, -8, -40, 16, 4, hItem.color);
      px(ctx, -6, -44, 12, 4, hItem.color);
      px(ctx, -3, -49, 7, 5, hItem.color);
      px(ctx, 0, -52, 3, 3, hItem.color);
      // Gold band + arcane stars
      px(ctx, -8, -38, 16, 2, hItem.accentColor);
      px(ctx, -3, -43, 2, 2, '#fde047');
      px(ctx, 2, -47, 2, 2, '#fef08a');
    } else if (hItem.id === 'santa_hat') {
      // Red knitted cap + pom-pom
      px(ctx, -11, -43, 22, 8, '#0f172a');
      px(ctx, -8, -46, 15, 4, '#0f172a');
      px(ctx, -10, -42, 20, 6, hItem.color);
      px(ctx, -7, -45, 13, 4, hItem.color);
      px(ctx, -6, -44, 6, 1.5, '#fca5a5');
      // Fluffy white brim & pom
      px(ctx, -12, -37, 24, 4, '#0f172a');
      px(ctx, -11, -36, 22, 2.5, hItem.accentColor);
      px(ctx, -12, -44, 4, 4, '#0f172a');
      px(ctx, -11, -43, 3, 3, '#ffffff');
    } else if (hItem.id === 'ninja_hood') {
      // Dark hood cap + trailing crimson headband
      px(ctx, -11, -36, 22, 6, '#0f172a');
      px(ctx, -10, -35, 20, 4, hItem.color);
      px(ctx, -11, -33, 22, 3, hItem.accentColor);
      // Flowing headband tails behind head
      px(ctx, -15, -33, 4, 2, hItem.accentColor);
      px(ctx, -17, -31, 3, 2, '#b91c1c');
      // Front metal plate
      px(ctx, 2, -33, 5, 2, '#cbd5e1');
    } else if (hItem.id === 'cyber_visor') {
      px(ctx, -6, -32, 18, 6, '#0f172a');
      px(ctx, -5, -31, 16, 4, hItem.color);
      px(ctx, -4, -30, 12, 1.5, '#cffafe');
      px(ctx, -6, -30, 2, 2, hItem.accentColor);
    } else if (hItem.id === 'galaxy_crown') {
      px(ctx, -11, -39, 22, 6, '#0f172a');
      px(ctx, -11, -45, 4, 7, '#0f172a');
      px(ctx, -2, -47, 5, 9, '#0f172a');
      px(ctx, 7, -45, 4, 7, '#0f172a');
      px(ctx, -10, -38, 20, 4, hItem.color);
      px(ctx, -10, -44, 3, 6, '#6d28d9');
      px(ctx, -1, -46, 3, 8, '#7c3aed');
      px(ctx, 8, -44, 2, 6, '#6d28d9');
      // Neon cosmic stars & center orb
      px(ctx, -1, -38, 3, 3, hItem.accentColor);
      px(ctx, 0, -38, 1, 1, '#ffffff');
      px(ctx, -7, -37, 2, 2, '#f472b6');
      px(ctx, 6, -37, 2, 2, '#f472b6');
      px(ctx, 0, -45, 1, 1, '#fef08a');
    } else if (hItem.id === 'samurai_helm') {
      // Kabuto dome + flared neck guard
      px(ctx, -12, -37, 24, 5, '#0f172a');
      px(ctx, -10, -42, 20, 6, '#0f172a');
      px(ctx, -11, -36, 22, 3, hItem.color);
      px(ctx, -9, -41, 18, 5, hItem.color);
      px(ctx, -8, -40, 6, 1.5, '#64748b');
      // Gold crescent crest
      px(ctx, -5, -46, 3, 4, hItem.accentColor);
      px(ctx, 3, -46, 3, 4, hItem.accentColor);
      px(ctx, -2, -43, 5, 3, hItem.accentColor);
      px(ctx, 0, -42, 2, 2, '#fef9c3');
    } else if (hItem.id === 'dragon_helm') {
      // Crimson horned dragon helm
      px(ctx, -11, -42, 22, 9, '#0f172a');
      px(ctx, -10, -41, 20, 7, hItem.color);
      // Curved golden horns
      px(ctx, -13, -46, 4, 5, '#0f172a');
      px(ctx, 9, -46, 4, 5, '#0f172a');
      px(ctx, -12, -45, 2, 4, hItem.accentColor);
      px(ctx, 10, -45, 2, 4, hItem.accentColor);
      // Crest ridge + glowing visor eye
      px(ctx, -1, -44, 3, 5, hItem.accentColor);
      px(ctx, 2, -36, 5, 2, '#fef08a');
    }

    ctx.restore();
  }

  if (wearables.tool && ITEMS[wearables.tool]) {
    const tItem = ITEMS[wearables.tool];
    ctx.save();
    ctx.translate(punchExtend, 0);
    ctx.scale(facing, 1);

    if (tItem.id === 'laser_drill' || tItem.id === 'void_drill') {
      // High-tech drill body + glowing plasma tip
      px(ctx, 7, -23, 12, 8, '#0f172a');
      px(ctx, 8, -22, 9, 6, tItem.color);
      px(ctx, 10, -21, 5, 2, tItem.accentColor);
      px(ctx, 17, -21, 5, 4, '#0f172a');
      px(ctx, 18, -20, 3, 2, tItem.id === 'void_drill' ? '#22d3ee' : '#fef08a');
      px(ctx, 9, -15, 3, 4, '#334155');
    } else if (tItem.id === 'obsidian_hammer') {
      // Heavy crystal warhammer
      px(ctx, 9, -27, 4, 15, '#0f172a');
      px(ctx, 10, -26, 2, 13, '#64748b');
      px(ctx, 5, -34, 12, 9, '#0f172a');
      px(ctx, 6, -33, 10, 7, tItem.color);
      px(ctx, 7, -32, 8, 2, tItem.accentColor);
      px(ctx, 12, -31, 2, 3, '#f3e8ff');
    } else if (tItem.id === 'galaxy_scythe') {
      // Cosmic scythe staff & sweeping neon crescent blade
      px(ctx, 9, -32, 4, 21, '#0f172a');
      px(ctx, 10, -31, 2, 19, '#6366f1');
      px(ctx, 8, -35, 13, 5, '#0f172a');
      px(ctx, 17, -31, 5, 7, '#0f172a');
      px(ctx, 9, -34, 11, 3, tItem.color);
      px(ctx, 18, -31, 3, 6, tItem.accentColor);
      px(ctx, 10, -34, 7, 1, '#e0f2fe');
    } else {
      // Crisp pixel pickaxe (wooden/metal shaft + curved pick head)
      px(ctx, 9, -28, 4, 16, '#0f172a');
      px(ctx, 10, -27, 2, 14, tItem.accentColor);
      // Pickaxe head
      px(ctx, 5, -31, 12, 5, '#0f172a');
      px(ctx, 14, -28, 4, 4, '#0f172a');
      px(ctx, 6, -30, 10, 3, tItem.color);
      px(ctx, 15, -27, 2, 2, tItem.color);
      px(ctx, 8, -30, 6, 1, '#ffffff');
    }

    ctx.restore();
  }
}

/**
 * Draws a crisp 18x18-grid pixel-art item icon onto any target canvas size.
 */
export function drawPixelItemIcon(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  size: number,
): void {
  const item = ITEMS[itemId];
  if (!item) return;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);

  if (item.category === 'block' || item.category === 'lock' || item.category === 'vending') {
    const pad = Math.max(1, Math.round(size * 0.08));
    const sprite = getTileCanvas(item.id, item, true);
    ctx.drawImage(sprite, pad, pad, size - pad * 2, size - pad * 2);
    ctx.restore();
    return;
  }

  // Scale to crisp 18x18 virtual pixel grid
  const s = size / 18;
  ctx.scale(s, s);

  if (item.id === 'fist') {
    // Pixel-art clenched fist
    px(ctx, 4, 4, 10, 10, '#0f172a');
    px(ctx, 5, 5, 8, 8, '#f5c79e');
    px(ctx, 5, 5, 8, 2, '#fde2c4'); // highlight
    px(ctx, 7, 5, 1, 3, '#b57b52'); // knuckle creases
    px(ctx, 10, 5, 1, 3, '#b57b52');
    px(ctx, 5, 9, 4, 3, '#d49a6a'); // thumb
    px(ctx, 6, 13, 6, 2, '#b57b52');
    ctx.restore();
    return;
  }

  if (item.id === 'wrench') {
    // Pixel-art steel mechanic wrench
    px(ctx, 10, 2, 6, 6, '#0f172a');
    px(ctx, 3, 9, 6, 6, '#0f172a');
    px(ctx, 6, 6, 6, 6, '#0f172a');
    // Jaws & handle
    px(ctx, 11, 3, 4, 4, '#cbd5e1');
    px(ctx, 13, 3, 2, 2, '#0f172a'); // jaw notch
    px(ctx, 4, 10, 4, 4, '#94a3b8');
    px(ctx, 7, 7, 4, 4, '#cbd5e1');
    px(ctx, 6, 8, 4, 4, '#94a3b8');
    px(ctx, 11, 4, 1, 1, '#ffffff');
    ctx.restore();
    return;
  }

  if (item.category === 'seed') {
    // Sprouting green stem + shaded seed orb
    px(ctx, 8, 2, 2, 4, '#15803d');
    px(ctx, 5, 2, 3, 2, '#4ade80');
    px(ctx, 10, 3, 3, 2, '#22c55e');
    // Seed body
    px(ctx, 4, 6, 10, 9, '#0f172a');
    px(ctx, 5, 7, 8, 7, item.color);
    px(ctx, 6, 8, 4, 3, item.accentColor);
    px(ctx, 6, 8, 2, 1, '#ffffff');
    ctx.restore();
    return;
  }

  if (item.category === 'wearable') {
    if (item.wearableSlot === 'wings') {
      if (item.wingStyle === 'jetpack') {
        px(ctx, 4, 2, 10, 12, '#0f172a');
        px(ctx, 5, 3, 8, 10, item.color);
        px(ctx, 5, 5, 8, 3, item.accentColor);
        px(ctx, 6, 3, 2, 8, 'rgba(255,255,255,0.3)');
        px(
          ctx,
          6,
          14,
          2,
          3,
          item.id === 'neon_jetpack' || item.id === 'quantum_jetpack' ? '#22d3ee' : '#f97316',
        );
        px(
          ctx,
          10,
          14,
          2,
          3,
          item.id === 'neon_jetpack'
            ? '#ec4899'
            : item.id === 'quantum_jetpack'
              ? '#818cf8'
              : '#facc15',
        );
      } else {
        px(ctx, 1, 3, 6, 6, '#0f172a');
        px(ctx, 4, 5, 7, 8, '#0f172a');
        px(ctx, 11, 3, 6, 6, '#0f172a');
        px(ctx, 7, 5, 7, 8, '#0f172a');
        px(ctx, 2, 4, 5, 4, item.color);
        px(ctx, 5, 6, 4, 6, item.color);
        px(ctx, 11, 4, 5, 4, item.color);
        px(ctx, 9, 6, 4, 6, item.color);
        px(ctx, 5, 7, 3, 3, item.accentColor);
        px(ctx, 10, 7, 3, 3, item.accentColor);
      }
    } else if (item.wearableSlot === 'tool') {
      if (item.id === 'laser_drill' || item.id === 'void_drill') {
        px(ctx, 2, 5, 11, 8, '#0f172a');
        px(ctx, 3, 6, 9, 6, item.color);
        px(ctx, 12, 7, 4, 4, '#0f172a');
        px(ctx, 13, 8, 2, 2, item.id === 'void_drill' ? '#22d3ee' : '#fef08a');
        px(ctx, 5, 7, 5, 2, item.accentColor);
      } else if (item.id === 'obsidian_hammer') {
        px(ctx, 8, 8, 3, 8, '#0f172a');
        px(ctx, 9, 9, 1, 6, '#94a3b8');
        px(ctx, 3, 2, 12, 7, '#0f172a');
        px(ctx, 4, 3, 10, 5, item.color);
        px(ctx, 5, 4, 8, 2, item.accentColor);
      } else if (item.id === 'galaxy_scythe') {
        px(ctx, 7, 4, 3, 12, '#0f172a');
        px(ctx, 8, 5, 1, 10, '#6366f1');
        px(ctx, 5, 2, 11, 4, '#0f172a');
        px(ctx, 12, 5, 4, 5, '#0f172a');
        px(ctx, 6, 3, 9, 2, item.color);
        px(ctx, 13, 5, 2, 4, item.accentColor);
        px(ctx, 7, 3, 5, 1, '#e0f2fe');
      } else {
        px(ctx, 8, 5, 3, 11, '#0f172a');
        px(ctx, 9, 6, 1, 9, item.accentColor);
        px(ctx, 3, 3, 12, 4, '#0f172a');
        px(ctx, 4, 4, 10, 2, item.color);
        px(ctx, 6, 4, 5, 1, '#ffffff');
      }
    } else {
      // Hat icons
      if (item.id === 'winter_crown' || item.id === 'crown_gold' || item.id === 'galaxy_crown') {
        px(ctx, 2, 5, 14, 9, '#0f172a');
        px(ctx, 3, 6, 3, 7, item.color);
        px(ctx, 7, 5, 4, 8, item.color);
        px(ctx, 12, 6, 3, 7, item.color);
        px(ctx, 3, 10, 12, 3, item.color);
        px(ctx, 8, 10, 2, 2, item.accentColor);
        if (item.id === 'galaxy_crown') {
          px(ctx, 4, 7, 1, 1, '#f472b6');
          px(ctx, 13, 7, 1, 1, '#fef08a');
        }
      } else if (item.id === 'samurai_helm') {
        px(ctx, 2, 7, 14, 7, '#0f172a');
        px(ctx, 3, 8, 12, 5, item.color);
        px(ctx, 4, 3, 3, 5, item.accentColor);
        px(ctx, 11, 3, 3, 5, item.accentColor);
        px(ctx, 7, 6, 4, 3, item.accentColor);
      } else if (item.id === 'dragon_helm') {
        px(ctx, 3, 6, 12, 8, '#0f172a');
        px(ctx, 4, 7, 10, 6, item.color);
        px(ctx, 1, 3, 3, 4, item.accentColor);
        px(ctx, 14, 3, 3, 4, item.accentColor);
        px(ctx, 8, 4, 2, 4, item.accentColor);
        px(ctx, 10, 10, 3, 2, '#fef08a');
      } else if (item.id === 'top_hat') {
        px(ctx, 2, 12, 14, 3, '#0f172a');
        px(ctx, 4, 3, 10, 10, '#0f172a');
        px(ctx, 5, 4, 8, 8, item.color);
        px(ctx, 5, 10, 8, 2, item.accentColor);
        px(ctx, 3, 13, 12, 1, item.color);
      } else if (item.id === 'wizard_hat') {
        px(ctx, 1, 12, 16, 3, '#0f172a');
        px(ctx, 4, 7, 10, 6, '#0f172a');
        px(ctx, 7, 2, 4, 6, '#0f172a');
        px(ctx, 5, 8, 8, 5, item.color);
        px(ctx, 8, 3, 2, 5, item.color);
        px(ctx, 5, 11, 8, 2, item.accentColor);
        px(ctx, 2, 13, 14, 1, item.color);
      } else if (item.id === 'cyber_visor') {
        px(ctx, 2, 6, 14, 6, '#0f172a');
        px(ctx, 3, 7, 12, 4, item.color);
        px(ctx, 4, 8, 8, 1, '#ecfeff');
      } else {
        px(ctx, 2, 5, 14, 9, '#0f172a');
        px(ctx, 3, 6, 12, 7, item.color);
        px(ctx, 3, 10, 12, 3, item.accentColor);
      }
    }
  }

  ctx.restore();
}
