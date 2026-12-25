import { reduceFrames, type ReduceSettings } from './convert';
import { flipWithin, stepFlipRange, type FlipRange, type FlipRanges } from './flip';
import { flipHorizontal, mainBounds, type Rect, type RgbaImage } from './image';
import { composeSheet, type CellGrid } from './sheet';

export const CELL_SIZE = 48;

/** 元の絵の種類。横向きは左向き。そろっていなくてもよい。 */
export const WALK_KEYS = [
  'frontStand',
  'frontStep',
  'backStand',
  'backStep',
  'sideStand',
  'sideStep1',
  'sideStep2',
] as const;
export type WalkKey = (typeof WALK_KEYS)[number];

export interface CellSource {
  key: WalkKey;
  flip: boolean;
}

const own = (key: WalkKey): CellSource => ({ key, flip: false });
const flipped = (key: WalkKey): CellSource => ({ key, flip: true });

/** ツクールの並び。行は下・左・右・上、列は一歩・立ち・逆の一歩。 */
export const WALK_LAYOUT: readonly (readonly CellSource[])[] = [
  [own('frontStep'), own('frontStand'), flipped('frontStep')],
  [own('sideStep1'), own('sideStand'), own('sideStep2')],
  [flipped('sideStep1'), flipped('sideStand'), flipped('sideStep2')],
  [own('backStep'), own('backStand'), flipped('backStep')],
];

/** 同じ向きの絵の組。先頭の立ち絵を位置の基準にする。 */
const DIRECTIONS: readonly (readonly WalkKey[])[] = [
  ['frontStand', 'frontStep'],
  ['backStand', 'backStep'],
  ['sideStand', 'sideStep1', 'sideStep2'],
];

/** pose = 立ちポーズの絵の中央、canvas = キャンバスの中央 */
export type CenterMode = 'pose' | 'canvas';

export interface WalkSettings extends Omit<ReduceSettings, 'dither'> {
  /** 1 = 48×48ドット、2 = 24×24ドットを2倍に拡大 */
  coarseness: 1 | 2;
  center: CenterMode;
  /** 正面と背面の逆の一歩で、左右反転する範囲。なければ首から下 */
  flipRanges?: FlipRanges;
}

export type WalkImages = Partial<Record<WalkKey, RgbaImage>>;

/** 設定を変えるたびに同じ絵を調べ直さないための控え */
const boundsCache = new WeakMap<RgbaImage, Rect | null>();

function cachedBounds(img: RgbaImage): Rect | null {
  let bounds = boundsCache.get(img);
  if (bounds === undefined) boundsCache.set(img, (bounds = mainBounds(img)));
  return bounds;
}

/**
 * 各絵から切り出す正方形の範囲を決める。ある絵だけを対象にする。
 * 大きさは全コマ共通。位置は向きごとに立ちポーズ（なければ最初の絵）の中心と足元で決め、同じ向きのコマ同士のずれは保つ。
 */
export function layoutWalk(images: WalkImages, center: CenterMode): Partial<Record<WalkKey, Rect>> {
  let canvas: RgbaImage | undefined;
  const bounds: Partial<Record<WalkKey, Rect>> = {};
  for (const key of WALK_KEYS) {
    const img = images[key];
    if (!img) continue;
    canvas ??= img;
    if (img.width !== canvas.width || img.height !== canvas.height) {
      throw new Error(
        `元の絵のキャンバスの大きさをそろえてください（${canvas.width}×${canvas.height} と ${img.width}×${img.height} が混ざっています）。`,
      );
    }
    const b = cachedBounds(img);
    if (!b) throw new Error('全体が透明の画像が含まれています。');
    bounds[key] = b;
  }
  if (!canvas) return {};

  const anchors: Partial<Record<WalkKey, { x: number; foot: number }>> = {};
  let half = 0;
  let above = 0;
  let below = 0;
  for (const keys of DIRECTIONS) {
    const present = keys.filter((key) => bounds[key]);
    if (present.length === 0) continue;
    const base = bounds[present[0]]!;
    const x = center === 'canvas' ? canvas.width / 2 : base.x + base.width / 2;
    const foot = base.y + base.height;
    for (const key of present) {
      const b = bounds[key]!;
      anchors[key] = { x, foot };
      half = Math.max(half, x - b.x, b.x + b.width - x);
      above = Math.max(above, foot - b.y);
      below = Math.max(below, b.y + b.height - foot);
    }
  }

  const size = Math.max(above + below, half * 2);
  const rects: Partial<Record<WalkKey, Rect>> = {};
  for (const key of WALK_KEYS) {
    const anchor = anchors[key];
    if (anchor) rects[key] = { x: anchor.x - size / 2, y: anchor.foot + below - size, width: size, height: size };
  }
  return rects;
}

/** 見本のコマが、元の絵のどこから作られたか */
export interface CellOrigin extends CellSource {
  rect: Rect;
  /** 反転したコマで、反転した範囲。null なら全体 */
  range: FlipRange | null;
}

export interface WalkResult {
  /** 1コマの一辺のドット数（48か24） */
  dotSize: number;
  /** 拡大前のシート。1ドット＝1画素 */
  sheet: RgbaImage;
  /** cells[行][列]。拡大前の1コマ。元の絵がなければ null */
  cells: CellGrid;
  origins: (CellOrigin | null)[][];
  palette: number[];
}

export function convertWalk(
  images: WalkImages,
  settings: WalkSettings,
  eyes: Partial<Record<WalkKey, RgbaImage>> = {},
): WalkResult {
  const rects = layoutWalk(images, settings.center);
  const keys = WALK_KEYS.filter((key) => rects[key]);
  const dotSize = CELL_SIZE / settings.coarseness;
  const { frames, palette } = reduceFrames(
    keys.map((key) => ({ image: images[key]!, eyes: eyes[key], rect: rects[key]! })),
    dotSize,
    dotSize,
    { ...settings, dither: false },
  );
  const sources = WALK_LAYOUT.map((row) => row.map(({ key }) => frames[keys.indexOf(key)] ?? null));
  const ranges = sources.map((row, y) => stepFlipRange(y, row, settings.flipRanges));
  const cells = WALK_LAYOUT.map((row, y) =>
    row.map(({ flip }, x) => {
      const frame = sources[y][x];
      const range = ranges[y];
      if (!frame || !flip) return frame;
      return range ? flipWithin(frame, range) : flipHorizontal(frame);
    }),
  );
  const origins = WALK_LAYOUT.map((row, y) =>
    row.map((source) => (rects[source.key] ? { ...source, rect: rects[source.key]!, range: ranges[y] } : null)),
  );
  return { dotSize, sheet: composeSheet(cells, dotSize), cells, origins, palette };
}

/** 「$」を1つだけ先頭に付け、ファイル名に使えない文字を除く。 */
export function walkFileName(name: string): string {
  const base = name
    .replace(/\.png$/i, '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/^[$!\s]+/, '')
    .trim();
  return `$${base || 'character'}.png`;
}
