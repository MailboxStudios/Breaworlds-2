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
    px(g, 0, 0, '#3e2415', GRID, GRID);
    // Horizontal plank bands with subtle depth shading
    px(g, 0, 0, '#4f2f1c', GRID, 5);
    px(g, 0, 0, '#5d3822', GRID, 1);
    px(g, 0, 6, '#462918', GRID, 5);
    px(g, 0, 6, '#53321e', GRID, 1);
    px(g, 0, 12, '#4d2d1b', GRID, 5);
    px(g, 0, 12, '#5a3621', GRID, 1);
    // Plank seams
    px(g, 0, 5, '#24140b', GRID, 1);
    px(g, 0, 11, '#24140b', GRID, 1);
    px(g, 0, 17, '#24140b', GRID, 1);
    // Vertical joins + subtle iron nail studs
    px(g, 8, 0, '#2e1a0f', 1, 5);
    px(g, 14, 6, '#2e1a0f', 1, 5);
    px(g, 4, 12, '#2e1a0f', 1, 5);
    scatterPixels(g, [[2, 2], [11, 2], [5, 8], [10, 8], [9, 14], [14, 15]], '#633c25', 3, 1);
    scatterPixels(g, [[1, 3], [12, 9], [7, 15]], '#341e11', 3, 1);
    scatterPixels(g, [[7, 1], [7, 4], [13, 7], [13, 10], [5, 13], [5, 16]], '#1c0f08', 1, 1);
    // Recessed ambient vignette edge
    px(g, 0, 0, 'rgba(0,0,0,0.16)', GRID, 1);
    px(g, 0, 0, 'rgba(0,0,0,0.12)', 1, GRID);
  } else {
    // Rich recessed cavern / dirt wall with layered strata
    px(g, 0, 0, '#281b14', GRID, GRID);
    scatterPixels(g, [[1, 1], [9, 2], [4, 7], [12, 8], [2, 13], [10, 14]], '#36251c', 3, 2);
    scatterPixels(g, [[6, 3], [14, 4], [8, 10], [1, 11], [13, 15]], '#3f2c22', 2, 1);
    scatterPixels(g, [[5, 5], [13, 6], [7, 12], [15, 2], [2, 9], [11, 16]], '#1d120d', 2, 1);
    scatterPixels(g, [[4, 8], [12, 3], [9, 15]], '#4d3a30', 1, 1);
    px(g, 0, 0, 'rgba(0,0,0,0.22)', GRID, 1);
    px(g, 0, 0, 'rgba(0,0,0,0.18)', 1, GRID);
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
    px(g, 0, 0, '#6e4225', GRID, GRID);
    scatterPixels(g, [[2, 7], [10, 8], [5, 12], [13, 13], [7, 15], [1, 14], [15, 10]], '#522f18', 2, 2);
    scatterPixels(g, [[6, 7], [14, 9], [3, 10], [11, 15], [9, 11], [1, 8]], '#895632', 2, 1);
    scatterPixels(g, [[4, 13], [12, 11], [15, 15]], '#a1a1aa', 1, 1); // tiny pebbles
    scatterPixels(g, [[5, 13], [13, 11]], '#64748b', 1, 1);

    if (topExposed) {
      px(g, 0, 0, '#438a39', GRID, 4);
      px(g, 0, 0, '#78d462', GRID, 1);
      px(g, 0, 1, '#5cb84d', GRID, 1);
      scatterPixels(g, [[3, 0], [8, 0], [14, 0]], '#98eb7d', 2, 1);
      // Hanging grass blades & soft underside shadow
      scatterPixels(g, [[1, 4], [4, 4], [8, 4], [11, 4], [15, 4]], '#438a39', 2, 2);
      scatterPixels(g, [[2, 6], [9, 6], [15, 6]], '#2e6326', 1, 1);
      scatterPixels(g, [[0, 4], [3, 4], [6, 4], [10, 4], [13, 4]], 'rgba(20, 10, 4, 0.35)', 1, 1);
    } else {
      drawBevelFrame(g, 'rgba(255,235,205,0.09)', 'rgba(0,0,0,0.28)', 'rgba(24,14,8,0.45)');
    }
    px(g, 0, GRID - 1, 'rgba(15, 23, 42, 0.38)', GRID, 1);
  } else if (tileId === 'snow_block') {
    px(g, 0, 0, '#d7e9f9', GRID, GRID);
    scatterPixels(g, [[2, 6], [11, 9], [5, 13], [14, 14], [8, 7], [1, 12]], '#aecde9', 2, 2);
    scatterPixels(g, [[4, 8], [13, 10], [9, 15], [3, 14]], '#f8fcff', 2, 1);
    scatterPixels(g, [[6, 11], [15, 8]], '#ffffff', 1, 1);
    if (topExposed) {
      px(g, 0, 0, '#ffffff', GRID, 4);
      px(g, 0, 4, '#c0ddf5', GRID, 1);
      scatterPixels(g, [[2, 4], [7, 4], [13, 4]], '#ffffff', 2, 2);
      scatterPixels(g, [[1, 5], [10, 5], [16, 5]], '#8db9dd', 1, 2);
      scatterPixels(g, [[4, 1], [11, 2]], '#e0f2fe', 2, 1);
    } else {
      drawBevelFrame(g, 'rgba(255,255,255,0.55)', '#92b9db', 'rgba(71, 104, 138, 0.42)');
    }
  } else if (tileId === 'rock_block') {
    px(g, 0, 0, '#626b79', GRID, GRID);
    // Faceted stone chunks with top light edge
    px(g, 1, 1, '#848e9d', 7, 5);
    px(g, 1, 1, '#9ea8b8', 7, 1);
    px(g, 10, 2, '#7b8595', 6, 6);
    px(g, 10, 2, '#959faf', 6, 1);
    px(g, 2, 9, '#768090', 8, 6);
    px(g, 2, 9, '#919bab', 7, 1);
    px(g, 11, 10, '#505866', 6, 7);
    // Cracks & mineral specks
    px(g, 8, 1, '#3e4652', 1, 8);
    px(g, 1, 8, '#3e4652', 11, 1);
    px(g, 10, 9, '#3e4652', 1, 8);
    scatterPixels(g, [[3, 4], [13, 5], [6, 12], [14, 13]], '#b8c1cf', 1, 1);
    drawBevelFrame(g, '#a6b0bf', '#3e4552');
  } else if (tileId === 'bedrock') {
    px(g, 0, 0, '#1e2531', GRID, GRID);
    px(g, 2, 2, '#2d3748', 5, 5);
    px(g, 10, 3, '#293242', 6, 4);
    px(g, 3, 10, '#27303f', 6, 5);
    px(g, 11, 11, '#161c26', 5, 5);
    scatterPixels(g, [[2, 2], [10, 3], [3, 10]], '#49566e', 3, 1);
    scatterPixels(g, [[7, 6], [13, 12]], '#0c1018', 2, 2);
    drawBevelFrame(g, '#3f4b61', '#0d121b', '#070a10');
  } else if (tileId === 'wood_block') {
    px(g, 0, 0, '#93582f', GRID, GRID);
    px(g, 1, 1, '#b67444', GRID - 2, 4);
    px(g, 1, 1, '#cc8958', GRID - 2, 1);
    px(g, 1, 7, '#a66639', GRID - 2, 4);
    px(g, 1, 7, '#bf7b4b', GRID - 2, 1);
    px(g, 1, 13, '#ae6c3d', GRID - 2, 4);
    px(g, 1, 13, '#c78353', GRID - 2, 1);
    // Plank borders & joins
    px(g, 0, 5, '#5d3418', GRID, 1);
    px(g, 0, 11, '#5d3418', GRID, 1);
    px(g, 9, 0, '#5d3418', 1, 6);
    px(g, 4, 6, '#5d3418', 1, 6);
    px(g, 13, 12, '#5d3418', 1, 6);
    scatterPixels(g, [[2, 3], [11, 3], [7, 9], [3, 15]], '#804823', 3, 1);
    scatterPixels(g, [[8, 2], [8, 4], [5, 7], [5, 10], [12, 13], [12, 16]], '#3f210e', 1, 1);
    drawBevelFrame(g, 'rgba(255,226,188,0.24)', '#5c3216');
  } else if (tileId === 'wood_platform') {
    px(g, 0, 0, '#b97743', GRID, 5);
    px(g, 0, 0, '#dfa066', GRID, 1);
    px(g, 0, 1, '#c9864f', GRID, 1);
    px(g, 0, 4, '#6b3d1b', GRID, 2);
    // Support side notches & trim
    px(g, 2, 6, '#5c3416', 2, 2);
    px(g, GRID - 4, 6, '#5c3416', 2, 2);
    px(g, 6, 1, '#844b24', 1, 3);
    px(g, 12, 1, '#844b24', 1, 3);
    px(g, 0, 0, 'rgba(15,23,42,0.62)', 1, 6);
    px(g, GRID - 1, 0, 'rgba(15,23,42,0.62)', 1, 6);
  } else if (tileId === 'brick_block') {
    px(g, 0, 0, '#cbd5e1', GRID, GRID); // mortar
    // Row 1
    px(g, 0, 0, '#b54f45', 8, 5);
    px(g, 9, 0, '#9f433a', 9, 5);
    px(g, 0, 0, '#d87266', 7, 1);
    px(g, 9, 0, '#c76156', 8, 1);
    px(g, 0, 4, '#7d3129', 8, 1);
    // Row 2
    px(g, 0, 6, '#9c3f36', 4, 5);
    px(g, 5, 6, '#c1594e', 8, 5);
    px(g, 14, 6, '#aa4a40', 4, 5);
    px(g, 5, 6, '#db786c', 7, 1);
    px(g, 5, 10, '#85352c', 8, 1);
    // Row 3
    px(g, 0, 12, '#b9554b', 9, 5);
    px(g, 10, 12, '#9a3e35', 8, 5);
    px(g, 0, 12, '#d57065', 8, 1);
    px(g, 10, 12, '#bd5c52', 7, 1);
    scatterPixels(g, [[2, 2], [12, 3], [8, 8], [4, 14], [14, 14]], '#e2a39b', 1, 1);
    px(g, 0, GRID - 1, '#5f6d7f', GRID, 1);
  } else if (tileId === 'glass_block') {
    px(g, 0, 0, 'rgba(165, 243, 252, 0.44)', GRID, GRID);
    px(g, 2, 2, 'rgba(224, 242, 254, 0.25)', GRID - 4, GRID - 4);
    drawBevelFrame(g, '#ecfeff', '#67e8f9', '#0e7490');
    // Crisp diagonal shine streaks
    scatterPixels(g, [[3, 5], [4, 4], [5, 3], [4, 12], [5, 11], [6, 10], [7, 9], [8, 8], [9, 7], [10, 6]], '#ffffff', 1, 1);
    scatterPixels(g, [[3, 3], [14, 14], [12, 4]], '#ffffff', 1, 1);
  } else if (tileId === 'marble_block') {
    px(g, 0, 0, '#f3f6fa', GRID, GRID);
    scatterPixels(g, [[3, 4], [4, 5], [5, 6], [6, 6], [10, 11], [11, 12], [12, 13], [13, 13]], '#cbd5e1', 2, 1);
    scatterPixels(g, [[11, 4], [12, 5], [4, 13], [5, 14], [7, 9]], '#dde4ee', 2, 1);
    scatterPixels(g, [[2, 2], [9, 3], [14, 8]], '#ffffff', 2, 1);
    drawBevelFrame(g, '#ffffff', '#94a3b8', '#475569');
  } else if (tileId === 'obsidian_block') {
    px(g, 0, 0, '#220e47', GRID, GRID);
    px(g, 2, 2, '#35176d', 6, 5);
    px(g, 10, 9, '#311466', 6, 6);
    scatterPixels(g, [[3, 3], [4, 4], [5, 5], [11, 10], [12, 11], [13, 12], [13, 4]], '#a855f7', 1, 1);
    scatterPixels(g, [[4, 3], [12, 10], [6, 13]], '#e9d5ff', 1, 1);
    drawBevelFrame(g, '#6b21a8', '#14072b', '#070210');
  } else if (tileId === 'ice_block') {
    px(g, 0, 0, '#52c2ee', GRID, GRID);
    px(g, 2, 2, '#7fd9fa', 6, 6);
    px(g, 10, 9, '#3eaddb', 6, 6);
    scatterPixels(g, [[3, 4], [4, 3], [5, 2], [9, 13], [10, 12], [11, 11], [12, 10], [6, 9]], '#e0f2fe', 1, 1);
    scatterPixels(g, [[3, 3], [14, 3]], '#ffffff', 1, 1);
    drawBevelFrame(g, '#cffafe', '#0284c7', '#0369a1');
  } else if (tileId === 'gold_block') {
    px(g, 0, 0, '#d99b06', GRID, GRID);
    px(g, 2, 2, '#f5c018', GRID - 4, GRID - 4);
    px(g, 4, 4, '#facc15', GRID - 8, GRID - 8);
    px(g, 3, 3, '#fef08a', 7, 2);
    px(g, 3, 3, '#fefce8', 3, 2);
    px(g, 12, 12, '#fffbeb', 2, 2);
    px(g, 3, GRID - 4, '#a16207', GRID - 6, 1);
    px(g, GRID - 4, 3, '#a16207', 1, GRID - 6);
    drawBevelFrame(g, '#fef08a', '#925806', '#6b3b0e');
  } else if (tileId === 'emerald_block') {
    px(g, 0, 0, '#04855d', GRID, GRID);
    px(g, 2, 2, '#0fa979', GRID - 4, GRID - 4);
    px(g, 4, 4, '#34d399', GRID - 8, GRID - 8);
    px(g, 6, 6, '#6ee7b7', GRID - 12, GRID - 12);
    px(g, 4, 4, '#ecfdf5', 3, 2);
    px(g, 12, 12, '#d1fae5', 2, 2);
    drawBevelFrame(g, '#6ee7b7', '#047857', '#064e3b');
  } else if (tileId === 'diamond_block') {
    px(g, 0, 0, '#0284c7', GRID, GRID);
    px(g, 2, 2, '#0ea5e9', GRID - 4, GRID - 4);
    px(g, 4, 4, '#38bdf8', GRID - 8, GRID - 8);
    px(g, 6, 6, '#7dd3fc', GRID - 12, GRID - 12);
    px(g, 4, 4, '#ffffff', 3, 2);
    px(g, 4, 6, '#e0f2fe', 1, 2);
    px(g, 11, 11, '#f0f9ff', 2, 2);
    drawBevelFrame(g, '#bae6fd', '#0369a1', '#0c4a6e');
  } else if (tileId === 'cloud_block') {
    px(g, 0, 0, '#ebf4ff', GRID, GRID);
    px(g, 1, 1, '#ffffff', GRID - 2, 9);
    px(g, 1, 12, '#c6daf4', GRID - 2, 5);
    scatterPixels(g, [[3, 3], [7, 2], [12, 3]], '#ffffff', 3, 2);
    drawBevelFrame(g, '#ffffff', '#8fb4e0', '#6488b8');
  } else if (tileId === 'chest_block') {
    px(g, 0, 0, '#85390c', GRID, GRID);
    px(g, 1, 1, '#b8560a', GRID - 2, 6);
    px(g, 1, 2, '#d97706', GRID - 2, 2);
    px(g, 1, 9, '#92400e', GRID - 2, 8);
    // Gold straps, rim & rivets
    px(g, 0, 7, '#f59e0b', GRID, 2);
    px(g, 3, 1, '#fbbf24', 2, GRID - 2);
    px(g, GRID - 5, 1, '#fbbf24', 2, GRID - 2);
    scatterPixels(g, [[3, 3], [13, 3], [3, 13], [13, 13]], '#fef08a', 1, 1);
    // Center clasp & jewel lock
    px(g, 7, 6, '#fde047', 4, 5);
    px(g, 8, 8, '#0f172a', 2, 2);
    px(g, 8, 7, '#fefce8', 2, 1);
    drawBevelFrame(g, '#f59e0b', '#451a03', '#1c0b01');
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
  } else if (tileId === 'ruby_block') {
    px(g, 0, 0, '#9f1239', GRID, GRID);
    px(g, 2, 2, '#e11d48', GRID - 4, GRID - 4);
    px(g, 4, 4, '#fb7185', GRID - 8, GRID - 8);
    px(g, 6, 6, '#fda4af', GRID - 12, GRID - 12);
    px(g, 4, 4, '#fff1f2', 3, 2);
    px(g, 11, 11, '#ffe4e6', 2, 2);
    drawBevelFrame(g, '#fda4af', '#881337', '#4c0519');
  } else if (tileId === 'amethyst_block') {
    px(g, 0, 0, '#6b21a8', GRID, GRID);
    px(g, 2, 2, '#9333ea', GRID - 4, GRID - 4);
    px(g, 4, 4, '#c084fc', GRID - 8, GRID - 8);
    px(g, 6, 6, '#e9d5ff', GRID - 12, GRID - 12);
    px(g, 4, 4, '#ffffff', 3, 2);
    px(g, 11, 11, '#f3e8ff', 2, 2);
    drawBevelFrame(g, '#d8b4fe', '#581c87', '#3b0764');
  } else if (tileId === 'sapphire_block') {
    px(g, 0, 0, '#1e40af', GRID, GRID);
    px(g, 2, 2, '#2563eb', GRID - 4, GRID - 4);
    px(g, 4, 4, '#60a5fa', GRID - 8, GRID - 8);
    px(g, 6, 6, '#93c5fd', GRID - 12, GRID - 12);
    px(g, 4, 4, '#eff6ff', 3, 2);
    px(g, 11, 11, '#dbeafe', 2, 2);
    drawBevelFrame(g, '#93c5fd', '#1e3a8a', '#172554');
  } else if (tileId === 'galaxy_block') {
    px(g, 0, 0, '#0f102e', GRID, GRID);
    px(g, 2, 2, '#1e1b4b', 14, 14);
    // Nebula swirls
    px(g, 3, 5, '#4c1d95', 6, 4);
    px(g, 8, 9, '#7e22ce', 6, 4);
    px(g, 5, 7, '#ec4899', 4, 2);
    px(g, 10, 4, '#0891b2', 4, 2);
    // Stars
    scatterPixels(g, [[3, 3], [14, 3], [6, 13], [12, 12], [9, 6]], '#ffffff', 1, 1);
    scatterPixels(g, [[11, 7], [4, 11]], '#67e8f9', 1, 1);
    scatterPixels(g, [[14, 14]], '#f472b6', 1, 1);
    drawBevelFrame(g, '#818cf8', '#312e81', '#090920');
  } else if (tileId === 'crystal_lantern') {
    // Chain hook
    px(g, 8, 0, '#94a3b8', 2, 3);
    // Gold cap & base
    px(g, 4, 3, '#f59e0b', 10, 2);
    px(g, 5, 14, '#f59e0b', 8, 2);
    px(g, 4, 13, '#b45309', 10, 1);
    // Glowing core
    px(g, 5, 5, '#0891b2', 8, 8);
    px(g, 6, 6, '#22d3ee', 6, 6);
    px(g, 7, 7, '#fef08a', 4, 4);
    px(g, 8, 8, '#ffffff', 2, 2);
    // Side brass bars
    px(g, 4, 5, '#92400e', 1, 8);
    px(g, 13, 5, '#92400e', 1, 8);
  } else if (tileId === 'checker_block') {
    const s = 9;
    px(g, 0, 0, '#f8fafc', s, s);
    px(g, s, 0, '#1e293b', s, s);
    px(g, 0, s, '#1e293b', s, s);
    px(g, s, s, '#f8fafc', s, s);
    px(g, 1, 1, '#ffffff', 7, 1);
    px(g, s + 1, s + 1, '#ffffff', 7, 1);
    px(g, s + 1, 1, '#334155', 7, 1);
    px(g, 1, s + 1, '#334155', 7, 1);
    drawBevelFrame(g, 'rgba(255,255,255,0.2)', 'rgba(0,0,0,0.22)', 'rgba(15,23,42,0.5)');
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
