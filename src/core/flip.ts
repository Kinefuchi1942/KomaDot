import { createImage, flipHorizontal, opaqueBounds, type RgbaImage } from './image';

/**
 * 逆の一歩を作るとき、左右反転する範囲。1コマの大きさに対する割合（0〜1）で持ち、粗さが変わっても使える。
 * コマの中央で折り返すため、範囲は必ず左右対称になる。外側は元のコマのまま残す。
 */
export interface FlipRange {
  top: number;
  bottom: number;
  width: number;
}

/** 正面と背面の範囲。ないものは「首から下」を絵から求める */
export interface FlipRanges {
  front?: FlipRange;
  back?: FlipRange;
}

export const FULL_FLIP: FlipRange = { top: 0, bottom: 1, width: 1 };

/** 範囲をドットの位置にしたもの。right と bottom は範囲の外側 */
export interface FlipBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** 範囲を1ドット単位にそろえる。少なくとも高さ1、幅2ドットを残す */
export function flipBox(range: FlipRange, dotSize: number): FlipBox {
  const top = clamp(Math.round(range.top * dotSize), 0, dotSize - 1);
  const bottom = clamp(Math.round(range.bottom * dotSize), top + 1, dotSize);
  const half = clamp(Math.round((range.width * dotSize) / 2), 1, dotSize / 2);
  return { left: dotSize / 2 - half, top, right: dotSize / 2 + half, bottom };
}

/** 範囲の中だけを、コマの中央で左右反転する */
export function flipWithin(img: RgbaImage, range: FlipRange): RgbaImage {
  const { left, top, right, bottom } = flipBox(range, img.width);
  const mirrored = flipHorizontal(img);
  const out = createImage(img.width, img.height);
  out.data.set(img.data);
  for (let y = top; y < bottom; y++) {
    const from = (y * img.width + left) * 4;
    const to = (y * img.width + right) * 4;
    out.data.set(mirrored.data.subarray(from, to), from);
  }
  return out;
}

/** 首を探す高さ。絵の上端から足元までに対する割合 */
const NECK_FROM = 0.3;
const NECK_TO = 0.7;

/** 首の幅が、それより上の最も広い段のこの割合を超えるなら、くびれがないとみなす */
const NECK_RATIO = 0.95;

/** 1段の、左端から右端までの幅 */
function rowWidth(img: RgbaImage, y: number): number {
  let left = img.width;
  let right = -1;
  for (let x = 0; x < img.width; x++) {
    if (img.data[(y * img.width + x) * 4 + 3] < 128) continue;
    left = Math.min(left, x);
    right = x;
  }
  return Math.max(0, right - left + 1);
}

/** 首から下の範囲。頭と足の間で、絵の幅が最も狭い段を首とみなす。くびれがなければ中ほどにする */
export function belowNeck(img: RgbaImage): FlipRange {
  const bounds = opaqueBounds(img);
  if (!bounds) return FULL_FLIP;
  const last = bounds.y + Math.floor(bounds.height * NECK_TO);
  const first = bounds.y + Math.floor(bounds.height * NECK_FROM);
  let neck = bounds.y + Math.floor(bounds.height / 2);
  let widest = 0;
  let narrowest = Infinity;
  for (let y = bounds.y; y <= last; y++) {
    const width = rowWidth(img, y);
    widest = Math.max(widest, width);
    if (y < first || width === 0 || width >= narrowest || width > widest * NECK_RATIO) continue;
    narrowest = width;
    neck = y;
  }
  return { ...FULL_FLIP, top: neck / img.height };
}

/** その行の逆の一歩に使う範囲。横向き（左右の行）は全体を反転するため null */
export function stepFlipRange(row: number, cells: readonly (RgbaImage | null)[], ranges: FlipRanges = {}): FlipRange | null {
  if (row !== 0 && row !== 3) return null;
  const chosen = row === 0 ? ranges.front : ranges.back;
  if (chosen) return chosen;
  // 足を開いていない立ちのほうが、首を見つけやすい
  const image = cells[1] ?? cells[0] ?? cells[2];
  return image ? belowNeck(image) : FULL_FLIP;
}
