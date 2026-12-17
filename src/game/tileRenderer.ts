import { GameItem, ITEMS } from './items';

// 18x18 logical pixel grid scaled cleanly 2x to 36x36 TILE_SIZE
const GRID = 18;
const tileCache = new Map<string, HTMLCanvasElement>();
const bgCache = new Map<string, HTMLCanvasElement>();

function makeTileCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = GRID;
  c.height = GRID;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

function px(g: CanvasRenderingContext2D, x: number, y: number, color: string, w = 1, h = 1): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function drawBevelFrame(
  g: CanvasRenderingContext2D,
  topHighlight: string,
  bottomShadow: string,
  outline = 'rgba(15, 23, 42, 0.55)',
): void {
  px(g, 1, 1, topHighlight, GRID - 2, 1);
  px(g, 1, 1, topHighlight, 1, GRID - 2);
  px(g, 1, GRID - 2, bottomShadow, GRID - 2, 1);
  px(g, GRID - 2, 1, bottomShadow, 1, GRID - 2);

  // Subtle perimeter outline
  px(g, 0, 0, outline, GRID, 1);
  px(g, 0, GRID - 1, outline, GRID, 1);
  px(g, 0, 0, outline, 1, GRID);
  px(g, GRID - 1, 0, outline, 1, GRID);
}

function scatterPixels(
  g: CanvasRenderingContext2D,
  coords: Array<[number, number]>,
  color: string,
  w = 1,
  h = 1,
): void {
  g.fillStyle = color;
  for (const [x, y] of coords) {
    g.fillRect(x, y, w, h);
  }
}

export function getBgTileCanvas(bgId: string): HTMLCanvasElement {
  const cached = bgCache.get(bgId);
  if (cached) return cached;

  const [c, g] = makeTileCanvas();
  if (bgId === 'wood_bg') {
    px(g, 0, 0, '#462a18', GRID, GRID);
    // Horizontal plank bands
    px(g, 0, 0, '#553420', GRID, 5);
    px(g, 0, 6, '#4b2d1b', GRID, 5);
    px(g, 0, 12, '#53321e', GRID, 6);
    // Plank seams
    px(g, 0, 5, '#2b190e', GRID, 1);
    px(g, 0, 11, '#2b190e', GRID, 1);
    px(g, 0, 17, '#2b190e', GRID, 1);
    // Vertical joins + nail studs
    px(g, 8, 0, '#362012', 1, 5);
    px(g, 14, 6, '#362012', 1, 5);
    px(g, 4, 12, '#362012', 1, 5);
    scatterPixels(g, [[2, 2], [11, 8], [9, 14]], '#664029', 3, 1);
    scatterPixels(g, [[7, 1], [7, 4], [13, 7], [13, 10], [5, 13], [5, 16]], '#24150c', 1, 1);
  } else {
    // Rich recessed cavern / dirt wall
    px(g, 0, 0, '#302119', GRID, GRID);
    scatterPixels(g, [[2, 3], [11, 2], [6, 9], [14, 11], [3, 14], [10, 15]], '#3e2b21', 2, 2);
    scatterPixels(g, [[5, 5], [13, 6], [8, 12], [15, 3], [1, 10]], '#241711', 2, 1);
    px(g, 0, 0, 'rgba(0,0,0,0.22)', GRID, 1);
    px(g, 0, 0, 'rgba(0,0,0,0.22)', 1, GRID);
  }

  bgCache.set(bgId, c);
  return c;
}

export function getTileCanvas(tileId: string, item: GameItem, topExposed: boolean): HTMLCanvasElement {
  const key = `${tileId}:${topExposed ? 'top' : 'mid'}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const [c, g] = makeTileCanvas();

  if (tileId === 'dirt_block') {
    px(g, 0, 0, '#74482a', GRID, GRID);
    scatterPixels(g, [[2, 7], [10, 8], [5, 12], [13, 13], [7, 15], [1, 14]], '#5a351d', 2, 2);
    scatterPixels(g, [[6, 7], [14, 9], [3, 10], [11, 15], [9, 11]], '#8c5a37', 2, 1);
    scatterPixels(g, [[4, 13], [12, 11]], '#94a3b8', 1, 1); // tiny pebble

    if (topExposed) {
      px(g, 0, 0, '#4a9340', GRID, 4);
      px(g, 0, 0, '#6dc25b', GRID, 1);
      px(g, 0, 1, '#5cad4e', GRID, 1);
      // Hanging grass blades
      scatterPixels(g, [[1, 4], [4, 4], [8, 4], [11, 4], [15, 4]], '#4a9340', 2, 2);
      scatterPixels(g, [[2, 6], [9, 6], [15, 6]], '#387630', 1, 1);
      px(g, 0, 4, 'rgba(0,0,0,0.25)', 1, 1);
    } else {
      drawBevelFrame(g, 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.25)', 'rgba(24,14,8,0.45)');
    }
    px(g, 0, GRID - 1, 'rgba(15, 23, 42, 0.35)', GRID, 1);
  } else if (tileId === 'snow_block') {
    px(g, 0, 0, '#dcebfa', GRID, GRID);
    scatterPixels(g, [[2, 6], [11, 9], [5, 13], [14, 14], [8, 7]], '#b7d4ee', 2, 2);
    scatterPixels(g, [[4, 8], [13, 10], [9, 15]], '#f8fcff', 2, 1);
    if (topExposed) {
      px(g, 0, 0, '#ffffff', GRID, 4);
      px(g, 0, 4, '#cce4f7', GRID, 1);
      scatterPixels(g, [[2, 4], [7, 4], [13, 4]], '#ffffff', 2, 2);
      scatterPixels(g, [[1, 5], [10, 5], [16, 5]], '#95bfdf', 1, 2);
    } else {
      drawBevelFrame(g, 'rgba(255,255,255,0.45)', '#9dc1df', 'rgba(71, 104, 138, 0.4)');
    }
  } else if (tileId === 'rock_block') {
    px(g, 0, 0, '#697280', GRID, GRID);
    // Faceted stone chunks
    px(g, 1, 1, '#848e9d', 7, 5);
    px(g, 10, 2, '#7c8695', 6, 6);
    px(g, 2, 9, '#7a8493', 8, 6);
    px(g, 11, 10, '#555d6b', 6, 7);
    // Cracks & bevels
    px(g, 8, 1, '#474f5c', 1, 8);
    px(g, 1, 8, '#474f5c', 11, 1);
    px(g, 10, 9, '#474f5c', 1, 8);
    drawBevelFrame(g, '#9ca6b5', '#424956');
  } else if (tileId === 'bedrock') {
    px(g, 0, 0, '#222936', GRID, GRID);
    px(g, 2, 2, '#30394a', 5, 5);
    px(g, 10, 3, '#2c3545', 6, 4);
    px(g, 3, 10, '#2a3242', 6, 5);
    px(g, 11, 11, '#1a202c', 5, 5);
    scatterPixels(g, [[2, 2], [10, 3], [3, 10]], '#434f65', 2, 1);
    drawBevelFrame(g, '#3b4559', '#0f141d', '#090d14');
  } else if (tileId === 'wood_block') {
    px(g, 0, 0, '#9c5f34', GRID, GRID);
    px(g, 1, 1, '#b57243', GRID - 2, 4);
    px(g, 1, 7, '#a56538', GRID - 2, 4);
    px(g, 1, 13, '#ad6b3c', GRID - 2, 4);
    // Plank borders & joins
    px(g, 0, 5, '#693c1d', GRID, 1);
    px(g, 0, 11, '#693c1d', GRID, 1);
    px(g, 9, 0, '#693c1d', 1, 6);
    px(g, 4, 6, '#693c1d', 1, 6);
    px(g, 13, 12, '#693c1d', 1, 6);
    scatterPixels(g, [[2, 2], [11, 3], [7, 8], [3, 14]], '#c68352', 3, 1);
    scatterPixels(g, [[8, 2], [8, 4], [5, 7], [5, 10], [12, 13], [12, 16]], '#4a2812', 1, 1);
    drawBevelFrame(g, 'rgba(255,220,180,0.2)', '#63371a');
  } else if (tileId === 'wood_platform') {
    px(g, 0, 0, '#b97743', GRID, 5);
    px(g, 0, 0, '#d6935a', GRID, 1);
    px(g, 0, 4, '#70411e', GRID, 2);
    // Support side notches
    px(g, 2, 6, '#5c3416', 2, 2);
    px(g, GRID - 4, 6, '#5c3416', 2, 2);
    px(g, 6, 1, '#8d5329', 1, 3);
    px(g, 12, 1, '#8d5329', 1, 3);
    px(g, 0, 0, 'rgba(15,23,42,0.6)', 1, 6);
    px(g, GRID - 1, 0, 'rgba(15,23,42,0.6)', 1, 6);
  } else if (tileId === 'brick_block') {
    px(g, 0, 0, '#cbd5e1', GRID, GRID); // mortar
    // Row 1
    px(g, 0, 0, '#b55248', 8, 5);
    px(g, 9, 0, '#a6473e', 9, 5);
    px(g, 0, 0, '#cf6a5f', 7, 1);
    px(g, 9, 0, '#c46056', 8, 1);
    // Row 2
    px(g, 0, 6, '#a2453c', 4, 5);
    px(g, 5, 6, '#be584e', 8, 5);
    px(g, 14, 6, '#ad4c42', 4, 5);
    px(g, 5, 6, '#d47065', 7, 1);
    // Row 3
    px(g, 0, 12, '#b9554b', 9, 5);
    px(g, 10, 12, '#9e4138', 8, 5);
    px(g, 0, 12, '#cf6a5f', 8, 1);
    px(g, 10, 12, '#bc5c52', 7, 1);
    px(g, 0, GRID - 1, '#64748b', GRID, 1);
  } else if (tileId === 'glass_block') {
    px(g, 0, 0, 'rgba(165, 243, 252, 0.42)', GRID, GRID);
    drawBevelFrame(g, '#ecfeff', '#67e8f9', '#0e7490');
    // Diagonal shine streak
    scatterPixels(g, [[3, 5], [4, 4], [5, 3], [4, 12], [5, 11], [6, 10], [7, 9], [8, 8], [9, 7]], '#ffffff', 1, 1);
    scatterPixels(g, [[3, 3], [14, 14]], '#ffffff', 1, 1);
  } else if (tileId === 'marble_block') {
    px(g, 0, 0, '#f1f5f9', GRID, GRID);
    scatterPixels(g, [[3, 4], [4, 5], [5, 6], [6, 6], [10, 11], [11, 12], [12, 13], [13, 13]], '#cbd5e1', 2, 1);
    scatterPixels(g, [[11, 4], [12, 5], [4, 13], [5, 14]], '#e2e8f0', 2, 1);
    drawBevelFrame(g, '#ffffff', '#94a3b8', '#475569');
  } else if (tileId === 'obsidian_block') {
    px(g, 0, 0, '#26104f', GRID, GRID);
    px(g, 2, 2, '#35176d', 6, 5);
    px(g, 10, 9, '#311466', 6, 6);
    scatterPixels(g, [[3, 3], [4, 4], [5, 5], [11, 10], [12, 11], [13, 12]], '#9333ea', 1, 1);
    scatterPixels(g, [[4, 3], [12, 10]], '#d8b4fe', 1, 1);
    drawBevelFrame(g, '#581c87', '#14072b', '#090314');
  } else if (tileId === 'ice_block') {
    px(g, 0, 0, '#5ac6f0', GRID, GRID);
    px(g, 2, 2, '#7dd8fa', 6, 6);
    px(g, 10, 9, '#44b2df', 6, 6);
    scatterPixels(g, [[3, 4], [4, 3], [5, 2], [9, 13], [10, 12], [11, 11], [12, 10]], '#e0f2fe', 1, 1);
    drawBevelFrame(g, '#bae6fd', '#0284c7', '#0369a1');
  } else if (tileId === 'gold_block') {
    px(g, 0, 0, '#eab308', GRID, GRID);
    px(g, 3, 3, '#facc15', GRID - 6, GRID - 6);
    px(g, 4, 4, '#fde047', 6, 2);
    px(g, 4, 4, '#fef9c3', 2, 2);
    px(g, 3, GRID - 4, '#ca8a04', GRID - 6, 1);
    px(g, GRID - 4, 3, '#ca8a04', 1, GRID - 6);
    drawBevelFrame(g, '#fef08a', '#a16207', '#713f12');
  } else if (tileId === 'emerald_block') {
    px(g, 0, 0, '#059669', GRID, GRID);
    px(g, 3, 3, '#10b981', GRID - 6, GRID - 6);
    px(g, 5, 5, '#34d399', GRID - 10, GRID - 10);
    px(g, 4, 4, '#d1fae5', 2, 2);
    drawBevelFrame(g, '#6ee7b7', '#047857', '#064e3b');
  } else if (tileId === 'diamond_block') {
    px(g, 0, 0, '#0ea5e9', GRID, GRID);
    px(g, 3, 3, '#38bdf8', GRID - 6, GRID - 6);
    px(g, 5, 5, '#7dd3fc', GRID - 10, GRID - 10);
    px(g, 4, 4, '#ffffff', 3, 2);
    px(g, 4, 6, '#e0f2fe', 1, 2);
    drawBevelFrame(g, '#bae6fd', '#0369a1', '#0c4a6e');
  } else if (tileId === 'cloud_block') {
    px(g, 0, 0, '#eff6ff', GRID, GRID);
    px(g, 1, 1, '#ffffff', GRID - 2, 9);
    px(g, 1, 12, '#cbdcf2', GRID - 2, 5);
    scatterPixels(g, [[3, 3], [7, 2], [12, 3]], '#ffffff', 3, 2);
    drawBevelFrame(g, '#ffffff', '#94b8e2', '#6488b8');
  } else if (tileId === 'chest_block') {
    px(g, 0, 0, '#92400e', GRID, GRID);
    px(g, 1, 1, '#b45309', GRID - 2, 6);
    px(g, 1, 9, '#92400e', GRID - 2, 8);
    // Gold straps & rim
    px(g, 0, 7, '#f59e0b', GRID, 2);
    px(g, 3, 1, '#fbbf24', 2, GRID - 2);
    px(g, GRID - 5, 1, '#fbbf24', 2, GRID - 2);
    // Center clasp & lock
    px(g, 7, 6, '#fde047', 4, 5);
    px(g, 8, 8, '#1e293b', 2, 2);
    drawBevelFrame(g, '#d97706', '#451a03', '#1c0b01');
  } else if (
    tileId === 'world_lock' ||
    tileId === 'titanium_lock' ||
    tileId === 'small_lock' ||
    tileId === 'medium_lock' ||
    tileId === 'huge_lock' ||
    tileId === 'vending_lock'
  ) {
    // Shackle arch
    px(g, 5, 1, '#cbd5e1', 8, 2);
    px(g, 4, 2, '#94a3b8', 2, 6);
    px(g, 12, 2, '#94a3b8', 2, 6);
    px(g, 6, 1, '#f8fafc', 5, 1);
    // Lock body
    px(g, 3, 7, item.color, 12, 10);
    px(g, 4, 8, item.accentColor, 10, 8);
    px(g, 4, 7, '#ffffff', 4, 1);
    // Keyhole / core gem
    px(g, 7, 10, '#0f172a', 4, 3);
    px(g, 8, 13, '#0f172a', 2, 3);
    px(g, 8, 11, item.color, 2, 1);
    // Outer outline
    px(g, 3, 7, '#0f172a', 12, 1);
    px(g, 3, 16, '#0f172a', 12, 1);
    px(g, 3, 7, '#0f172a', 1, 10);
    px(g, 14, 7, '#0f172a', 1, 10);
  } else if (tileId === 'spikes_block') {
    px(g, 0, 15, '#334155', GRID, 3);
    for (let s = 0; s < 3; s++) {
      const sx = s * 6;
      px(g, sx + 2, 6, '#e2e8f0', 1, 9);
      px(g, sx + 3, 6, '#94a3b8', 1, 9);
      px(g, sx + 1, 10, '#cbd5e1', 1, 5);
      px(g, sx + 4, 10, '#475569', 1, 5);
      px(g, sx + 2, 5, '#ffffff', 2, 1);
    }
  } else if (tileId === 'bouncy_shroom') {
    // Stem
    px(g, 6, 10, '#e2e8f0', 6, 8);
    px(g, 6, 10, '#94a3b8', 1, 8);
    px(g, 11, 10, '#cbd5e1', 1, 8);
    // Dome cap
    px(g, 2, 4, item.color, GRID - 4, 7);
    px(g, 1, 6, item.color, GRID - 2, 4);
    px(g, 3, 3, '#f472b6', GRID - 6, 2);
    scatterPixels(g, [[4, 5], [9, 4], [13, 6]], item.accentColor, 2, 2);
    px(g, 2, 10, '#701a75', GRID - 4, 1);
  } else if (tileId === 'sign_block') {
    px(g, 8, 10, '#5c3416', 2, 8);
    px(g, 2, 2, '#92400e', GRID - 4, 9);
    px(g, 3, 3, '#b45309', GRID - 6, 7);
    px(g, 4, 5, '#fde68a', GRID - 8, 1);
    px(g, 4, 7, '#fcd34d', GRID - 10, 1);
    px(g, 2, 2, '#451a03', GRID - 4, 1);
    px(g, 2, 10, '#451a03', GRID - 4, 1);
  } else if (tileId === 'vending_machine') {
    px(g, 1, 1, '#0f172a', GRID - 2, GRID - 1);
    px(g, 2, 2, '#2563eb', GRID - 4, GRID - 3);
    px(g, 3, 3, '#0ea5e9', GRID - 6, 8);
    px(g, 4, 4, '#bae6fd', 2, 6);
    px(g, 7, 5, '#facc15', 5, 4);
    px(g, 4, 13, '#facc15', 5, 2);
    px(g, 10, 12, '#0f172a', 4, 4);
  } else if (tileId === 'white_door') {
    px(g, 2, 1, '#f8fafc', GRID - 4, GRID - 1);
    px(g, 4, 3, '#1e3a8a', GRID - 8, GRID - 4);
    px(g, 5, 4, '#38bdf8', GRID - 10, GRID - 6);
    px(g, 6, 5, '#bae6fd', 2, GRID - 8);
    px(g, 12, 9, '#facc15', 2, 2);
  } else if (tileId === 'torch_block') {
    px(g, 7, 7, '#5c3416', 4, 10);
    px(g, 8, 8, '#92400e', 1, 8);
    px(g, 6, 6, '#475569', 6, 2);
    px(g, 6, 2, '#ea580c', 6, 5);
    px(g, 7, 1, '#facc15', 4, 5);
    px(g, 8, 3, '#fefce8', 2, 2);
  } else if (tileId === 'water_block') {
    px(g, 0, 2, '#0284c7', GRID, GRID - 2);
    px(g, 0, 2, '#7dd3fc', GRID, 2);
    scatterPixels(g, [[3, 7], [10, 10], [5, 14]], '#bae6fd', 4, 1);
  } else if (tileId === 'lava_block') {
    px(g, 0, 2, '#dc2626', GRID, GRID - 2);
    px(g, 0, 2, '#f97316', GRID, 3);
    scatterPixels(g, [[3, 4], [10, 8], [5, 13]], '#fef08a', 4, 2);
  } else if (tileId === 'neon_block') {
    px(g, 0, 0, '#0f172a', GRID, GRID);
    drawBevelFrame(g, '#22d3ee', '#06b6d4', '#083344');
    px(g, 5, 5, '#f472b6', 8, 8);
    px(g, 7, 7, '#fdf2f8', 4, 4);
  } else if (tileId === 'rainbow_block') {
    const bands = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#a855f7'];
    for (let i = 0; i < bands.length; i++) {
      px(g, 0, i * 3, bands[i], GRID, 3);
    }
    drawBevelFrame(g, 'rgba(255,255,255,0.45)', 'rgba(0,0,0,0.28)');
  } else {
    px(g, 0, 0, item.color, GRID, GRID);
    px(g, 3, 3, item.accentColor, 4, 3);
    px(g, 11, 11, item.accentColor, 4, 3);
    drawBevelFrame(g, 'rgba(255,255,255,0.28)', 'rgba(0,0,0,0.32)');
  }

  tileCache.set(key, c);
  return c;
}

export function drawTexturedDropIcon(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  cx: number,
  cy: number,
  size: number,
): void {
  const item = ITEMS[itemId];
  if (!item) return;

  if (item.category === 'seed') {
    const r = size * 0.44;
    ctx.fillStyle = item.color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = item.accentColor;
    ctx.beginPath();
    ctx.arc(cx - r * 0.28, cy - r * 0.25, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const sprite = getTileCanvas(itemId, item, true);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, cx - size / 2, cy - size / 2, size, size);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(cx - size / 2, cy - size / 2, size, size);
  ctx.restore();
}
