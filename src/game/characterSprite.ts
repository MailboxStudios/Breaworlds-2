import { deriveSkinPalette, normalizeSkinColor } from './skinColors';

// 32x32 pixel-art grid derived directly from normalbase_e4732bd2.png (cols 7..27, rows 1..31)
// Legend: . = transparent, S = skin base, H = highlight, M = mid-shadow, D = dark outline/mouth,
// W = pure white, U = soft off-white, G = gray shadow, K = pupil black
const BODY_ROWS: string[] = [
  '................................', // 00
  '.........MMMMMMMMHHHHHHHHH......', // 01 head top
  '........MMSSSSSSSSSSSSSSSSH.....', // 02
  '........MMSSSSHSHHHHSHHHSSH.....', // 03
  '........MMSSSSSSSSSSSSSSSSH.....', // 04
  '........MMSSSSSHHHSSSHHHSSH.....', // 05 brows
  '.......MMMSSSSWWKKWSWWKKWSH.....', // 06 ear + eyes
  '.......MMMSSSSUWKKWHUWKKWSH.....', // 07 ear + eyes
  '.......MMMSSSSSUWWSSHUWWSSH.....', // 08 ear + eyes lower
  '........MMSSSSSSSSMSSHSSSSH.....', // 09 nose bridge
  '........MMSSSSSSSSSMMMSSSSH.....', // 10 nose tip
  '........MMSSSSSSDSSSSSSSSSH.....', // 11 smirk corner
  '........MMSSSSSSSDDDDDSSSSH.....', // 12 smirk
  '........MMSSSSSSSSSSSSSSSSH.....', // 13 chin
  '.........MMMSSSSSSSSSSSHHH......', // 14 jaw
  '...........DMMMMMMMMMMMS........', // 15 neck
  '..........DMMMMMMMMMMMMMS.......', // 16 collar
  '.........MMSSSSSSSMSSSSSSS......', // 17 shoulders
  '...........SSSSSSSMSSSSSSS......', // 18 torso (front arm drawn separately)
  '...........MSSSSSSMSSSSMSS......', // 19 chest
  '...........SSMMMMSMMMMSSS.......', // 20 pecs
  '...........SSSSSSSSSSSSSS.......', // 21 waist
  '...........SSSSSMSMSSSSSS.......', // 22 abs
  '...........SSSSMSSSMSSSSS.......', // 23 abs
  '............SSSSSSSSSSSSSM......', // 24 hips + back hand
  '............UWUUUWUUUUUGGM......', // 25 underwear top + back hand
  '............UWWWWWWUUGGGHM......', // 26 underwear mid
  '.........MMMGGGGGGGGGGGSMM......', // 27 underwear bottom
];

// Front arm & fist (cols 7..12, rows 18..26) so it animates during punches
const ARM_ROWS: Array<{ row: number; colStart: number; pixels: string }> = [
  { row: 18, colStart: 8, pixels: 'MSHM' },
  { row: 19, colStart: 8, pixels: 'MSHM' },
  { row: 20, colStart: 8, pixels: 'MSHM' },
  { row: 21, colStart: 8, pixels: 'MSHM' },
  { row: 22, colStart: 8, pixels: 'MSHM' },
  { row: 23, colStart: 8, pixels: 'MSHM' },
  { row: 24, colStart: 7, pixels: 'MSHHHM' },
  { row: 25, colStart: 7, pixels: 'MSHHHM' },
  { row: 26, colStart: 7, pixels: 'MSSSHM' },
];

const BACK_LEG_ROWS: Array<{ row: number; colStart: number; pixels: string }> = [
  { row: 28, colStart: 20, pixels: 'MMSSM' },
  { row: 29, colStart: 20, pixels: 'MMSSSM' },
  { row: 30, colStart: 20, pixels: 'MMSSSHM' },
  { row: 31, colStart: 20, pixels: 'MMMHMHM' },
];

const FRONT_LEG_ROWS: Array<{ row: number; colStart: number; pixels: string }> = [
  { row: 28, colStart: 10, pixels: 'MMSSM' },
  { row: 29, colStart: 10, pixels: 'MMSSSM' },
  { row: 30, colStart: 10, pixels: 'MMSSSHM' },
  { row: 31, colStart: 10, pixels: 'MMMHMHM' },
];

const SPRITE_CENTER_X = 17.5;
const SPRITE_HEIGHT = 32;

interface CachedCharacterSprites {
  body: HTMLCanvasElement;
  arm: HTMLCanvasElement;
  backLeg: HTMLCanvasElement;
  frontLeg: HTMLCanvasElement;
}

const spriteCache = new Map<string, CachedCharacterSprites>();

function createPartCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function getSpritesForSkin(skinColor?: string | null): CachedCharacterSprites {
  const norm = normalizeSkinColor(skinColor);
  const existing = spriteCache.get(norm);
  if (existing) return existing;

  const pal = deriveSkinPalette(norm);

  const paintChar = (ctx: CanvasRenderingContext2D, x: number, y: number, ch: string) => {
    if (ch === '.' || !(ch in pal)) return;
    ctx.fillStyle = pal[ch as keyof typeof pal];
    ctx.fillRect(x, y, 1, 1);
  };

  const body = createPartCanvas(32, 32);
  const bCtx = body.getContext('2d');
  if (bCtx) {
    for (let y = 0; y < BODY_ROWS.length; y++) {
      const row = BODY_ROWS[y];
      for (let x = 0; x < row.length; x++) {
        paintChar(bCtx, x, y, row[x]);
      }
    }
  }

  const arm = createPartCanvas(32, 32);
  const aCtx = arm.getContext('2d');
  if (aCtx) {
    for (const seg of ARM_ROWS) {
      for (let i = 0; i < seg.pixels.length; i++) {
        paintChar(aCtx, seg.colStart + i, seg.row, seg.pixels[i]);
      }
    }
  }

  const backLeg = createPartCanvas(32, 32);
  const blCtx = backLeg.getContext('2d');
  if (blCtx) {
    for (const seg of BACK_LEG_ROWS) {
      for (let i = 0; i < seg.pixels.length; i++) {
        paintChar(blCtx, seg.colStart + i, seg.row, seg.pixels[i]);
      }
    }
  }

  const frontLeg = createPartCanvas(32, 32);
  const flCtx = frontLeg.getContext('2d');
  if (flCtx) {
    for (const seg of FRONT_LEG_ROWS) {
      for (let i = 0; i < seg.pixels.length; i++) {
        paintChar(flCtx, seg.colStart + i, seg.row, seg.pixels[i]);
      }
    }
  }

  const created = { body, arm, backLeg, frontLeg };
  spriteCache.set(norm, created);
  return created;
}

/**
 * Draws the pixel-art character centered at x=0 with feet resting on y=0.
 * Faces right (+X) when facing === 1, left (-X) when facing === -1.
 */
export function drawPixelCharacter(
  ctx: CanvasRenderingContext2D,
  options: {
    skinColor?: string | null;
    facing?: 1 | -1;
    scale?: number;
    walkStride?: number;
    punchExtend?: number;
  } = {},
): void {
  const {
    skinColor,
    facing = 1,
    scale = 1.125,
    walkStride = 0,
    punchExtend = 0,
  } = options;
  const sprites = getSpritesForSkin(skinColor);
  const size = 32 * scale;
  const drawX = -SPRITE_CENTER_X * scale;
  const drawY = -SPRITE_HEIGHT * scale;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (facing === -1) {
    ctx.scale(-1, 1);
  }

  // Back leg, front leg (with walk stride), torso+head, and punching front arm
  ctx.drawImage(sprites.backLeg, drawX - walkStride * 0.65, drawY, size, size);
  ctx.drawImage(sprites.frontLeg, drawX + walkStride * 0.65, drawY, size, size);
  ctx.drawImage(sprites.body, drawX, drawY, size, size);
  ctx.drawImage(sprites.arm, drawX + Math.abs(punchExtend) * 0.75, drawY - Math.abs(punchExtend) * 0.25, size, size);

  ctx.restore();
}
