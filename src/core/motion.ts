import { reduceFrames, type ReduceSettings } from './convert';
import { blit, createImage, enlarge, mainBounds, opaqueBounds, type Rect, type RgbaImage } from './image';
import { CELL_SIZE, type CenterMode } from './walk';

/** 1枚のドット絵を部位に分け、ドット単位で上下にずらして動きの下地を作る。色は増えない。 */

export type Motion = 'idle' | 'step';

/** 部位の境目。単位はドットで、値の行・列は下側・右側の部位に入る */
export interface PartLines {
  /** 頭と体の境目 */
  neck: number;
  /** 体と足の境目 */
  waist: number;
  /** 腕の下端 */
  hand: number;
  /** 絵の左側の腕と胴の境目 */
  torsoLeft: number;
  /** 胴と絵の右側の腕の境目 */
  torsoRight: number;
  /** 左右の足の境目 */
  center: number;
}

export interface MotionSettings {
  /** 体が沈む量 */
  bob: number;
  /** 足を上げる量（足踏みのみ） */
  lift: number;
  /** 腕を上下に振る量（足踏みのみ） */
  swing: number;
}

export interface BaseSettings extends Omit<ReduceSettings, 'dither'> {
  coarseness: 1 | 2;
  center: CenterMode;
}

export interface BaseDots {
  /** 拡大前のドット絵。48×48 か 24×24 */
  dots: RgbaImage;
  coarseness: 1 | 2;
}

export interface MotionFrame {
  dots: RgbaImage;
  /** 穴になった所と、ツールが色を補った所。手直しの目印 */
  repairs: Uint8Array;
}

/** パーツの番号。重ねる順（奥から手前） */
export const PART = { none: 0, legLeft: 1, legRight: 2, torso: 3, armLeft: 4, armRight: 5, head: 6 } as const;

export const isCellSized = (img: RgbaImage) => img.width === CELL_SIZE && img.height === CELL_SIZE;

/** イラスト1枚を1コマ分のドット絵にする。 */
export function convertBase(image: RgbaImage, settings: BaseSettings, eyes?: RgbaImage): BaseDots {
  const b = mainBounds(image);
  if (!b) throw new Error('絵が見つかりません。全体が透明の画像です。');
  const x = settings.center === 'canvas' ? image.width / 2 : b.x + b.width / 2;
  const size = Math.max(b.height, 2 * Math.max(x - b.x, b.x + b.width - x));
  const rect: Rect = { x: x - size / 2, y: b.y + b.height - size, width: size, height: size };
  const n = CELL_SIZE / settings.coarseness;
  const { frames } = reduceFrames([{ image, eyes, rect }], n, n, { ...settings, dither: false });
  return { dots: frames[0], coarseness: settings.coarseness };
}

/** 手直し済みの48×48のドット絵を、色を変えずに受け取る。2×2ずつ同じ色なら24×24として扱う。 */
export function readBase(img: RgbaImage): BaseDots {
  if (!isCellSized(img)) throw new Error('ドット絵は48×48で用意してください。');
  const dots = createImage(CELL_SIZE, CELL_SIZE);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] < 128) continue;
    dots.data.set(img.data.subarray(i, i + 3), i);
    dots.data[i + 3] = 255;
  }
  if (!opaqueBounds(dots)) throw new Error('絵が見つかりません。全体が透明の画像です。');
  const half = createImage(CELL_SIZE / 2, CELL_SIZE / 2);
  for (let y = 0; y < half.height; y++) {
    for (let x = 0; x < half.width; x++) {
      const s = (y * 2 * CELL_SIZE + x * 2) * 4;
      half.data.set(dots.data.subarray(s, s + 4), (y * half.width + x) * 4);
    }
  }
  const doubled = enlarge(half, 2).data.every((v, i) => v === dots.data[i]);
  return doubled ? { dots: half, coarseness: 2 } : { dots, coarseness: 1 };
}

/** 2〜3頭身の正面絵を想定した、境目の初期値 */
export function defaultLines(dots: RgbaImage): PartLines {
  const b = opaqueBounds(dots);
  if (!b) throw new Error('絵が見つかりません。全体が透明の画像です。');
  const neck = b.y + Math.round(b.height * 0.62);
  const waist = b.y + Math.round(b.height * 0.83);
  let left = dots.width;
  let right = 0;
  for (let y = neck; y < waist; y++) {
    for (let x = 0; x < dots.width; x++) {
      if (dots.data[(y * dots.width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
    }
  }
  if (right <= left) [left, right] = [b.x, b.x + b.width];
  const arm = Math.round((right - left) * 0.18);
  return {
    neck,
    waist,
    hand: waist,
    torsoLeft: left + arm,
    torsoRight: right - arm,
    center: Math.round((left + right) / 2),
  };
}

/** 各ドットがどの部位かを返す。 */
export function partMap(dots: RgbaImage, lines: PartLines): Uint8Array {
  const map = new Uint8Array(dots.width * dots.height);
  for (let p = 0; p < map.length; p++) {
    if (dots.data[p * 4 + 3] === 0) continue;
    const x = p % dots.width;
    const y = (p - x) / dots.width;
    if (y < lines.neck) map[p] = PART.head;
    else if (y < lines.hand && x < lines.torsoLeft) map[p] = PART.armLeft;
    else if (y < lines.hand && x >= lines.torsoRight) map[p] = PART.armRight;
    else if (y < lines.waist) map[p] = PART.torso;
    else map[p] = x < lines.center ? PART.legLeft : PART.legRight;
  }
  return map;
}

/** 部位番号ごとの、下方向へのずれ */
type Shifts = readonly number[];

function shiftsOf(motion: Motion, { bob, lift, swing }: MotionSettings): Shifts[] {
  if (motion === 'idle') {
    // 頭が先に沈み、体が追う
    const head = Math.ceil(bob / 2);
    const body = Math.floor(bob / 2);
    return [
      [0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, body, body, body, head],
      [0, 0, 0, bob, bob, bob, bob],
    ];
  }
  // 上げた足と反対側の腕を上げる
  return [
    [0, -lift, 0, bob, bob + swing, bob - swing, bob],
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, -lift, bob, bob - swing, bob + swing, bob],
  ];
}

function compose(dots: RgbaImage, parts: Uint8Array, shifts: Shifts): MotionFrame {
  const { width, height } = dots;
  const out = createImage(width, height);
  const repairs = new Uint8Array(width * height);
  const copy = (from: number, to: number) => out.data.set(dots.data.subarray(from * 4, from * 4 + 4), to * 4);
  const empty = (p: number) => out.data[p * 4 + 3] === 0;

  for (let part = 1; part < shifts.length; part++) {
    for (let p = 0; p < parts.length; p++) {
      const to = p + shifts[part] * width;
      if (parts[p] === part && to >= 0 && to < parts.length) copy(p, to);
    }
  }

  // つながっていた部位が離れてできたすき間は、動いた側の端の色で埋める
  for (let p = 0; p < parts.length; p++) {
    const shift = shifts[parts[p]];
    if (shift === 0) continue;
    const back = shift > 0 ? -width : width;
    const next = parts[p + back];
    if (!next || next === parts[p]) continue;
    for (let i = 0; i < Math.abs(shift); i++) {
      const to = p - back * i;
      if (to < 0 || to >= parts.length || !empty(to)) continue;
      copy(p, to);
      repairs[to] = 1;
    }
  }

  // 外側とつながっていない透明な所のうち、元は塗られていた所を穴とみなす
  const outside = new Uint8Array(width * height);
  const stack: number[] = [];
  const visit = (p: number) => {
    if (outside[p] || !empty(p)) return;
    outside[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < width; x++) [x, (height - 1) * width + x].forEach(visit);
  for (let y = 0; y < height; y++) [y * width, y * width + width - 1].forEach(visit);
  while (stack.length > 0) {
    const p = stack.pop()!;
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < width * (height - 1)) visit(p + width);
  }
  for (let p = 0; p < parts.length; p++) if (empty(p) && !outside[p] && parts[p]) repairs[p] = 1;
  return { dots: out, repairs };
}

/** ツクールの再生順（1→2→3→2）に合わせた3コマを作る。足踏みの2コマ目は元のドット絵のまま。 */
export function generateMotion(
  dots: RgbaImage,
  lines: PartLines,
  motion: Motion,
  settings: MotionSettings,
): MotionFrame[] {
  const parts = partMap(dots, lines);
  return shiftsOf(motion, settings).map((shifts) => compose(dots, parts, shifts));
}

/** コマを横に並べる。rows を増やすと同じ行を繰り返す（4で「$」付きファイルの144×192）。 */
export function motionSheet(frames: readonly RgbaImage[], coarseness: number, rows = 1): RgbaImage {
  const sheet = createImage(CELL_SIZE * frames.length, CELL_SIZE * rows);
  frames.forEach((frame, x) => {
    const cell = enlarge(frame, coarseness);
    for (let y = 0; y < rows; y++) blit(sheet, cell, x * CELL_SIZE, y * CELL_SIZE);
  });
  return sheet;
}
