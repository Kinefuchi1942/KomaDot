import { reduceFrames, type ReduceSettings } from './convert';
import { blit, createImage, enlarge, flipHorizontal, mainBounds, type Rect, type RgbaImage } from './image';

export const CELL_SIZE = 48;

/** 描いてもらう7枚。横向きは左向き。 */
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
}

export type WalkImages = Record<WalkKey, RgbaImage>;

/** 設定を変えるたびに同じ絵を調べ直さないための控え */
const boundsCache = new WeakMap<RgbaImage, Rect | null>();

function cachedBounds(img: RgbaImage): Rect | null {
  let bounds = boundsCache.get(img);
  if (bounds === undefined) boundsCache.set(img, (bounds = mainBounds(img)));
  return bounds;
}

/**
 * 各絵から切り出す正方形の範囲を決める。
 * 大きさは全コマ共通。位置は向きごとに立ちポーズの中心と足元で決め、同じ向きのコマ同士のずれは保つ。
 */
export function layoutWalk(images: WalkImages, center: CenterMode): Record<WalkKey, Rect> {
  const { width, height } = images.frontStand;
  const bounds = {} as Record<WalkKey, Rect>;
  for (const key of WALK_KEYS) {
    const img = images[key];
    if (img.width !== width || img.height !== height) {
      throw new Error(
        `7枚のキャンバスの大きさをそろえてください（${width}×${height} と ${img.width}×${img.height} が混ざっています）。`,
      );
    }
    const b = cachedBounds(img);
    if (!b) throw new Error('全体が透明の画像が含まれています。');
    bounds[key] = b;
  }

  const anchors = {} as Record<WalkKey, { x: number; foot: number }>;
  let half = 0;
  let above = 0;
  let below = 0;
  for (const keys of DIRECTIONS) {
    const stand = bounds[keys[0]];
    const x = center === 'canvas' ? width / 2 : stand.x + stand.width / 2;
    const foot = stand.y + stand.height;
    for (const key of keys) {
      const b = bounds[key];
      anchors[key] = { x, foot };
      half = Math.max(half, x - b.x, b.x + b.width - x);
      above = Math.max(above, foot - b.y);
      below = Math.max(below, b.y + b.height - foot);
    }
  }

  const size = Math.max(above + below, half * 2);
  const rects = {} as Record<WalkKey, Rect>;
  for (const key of WALK_KEYS) {
    const { x, foot } = anchors[key];
    rects[key] = { x: x - size / 2, y: foot + below - size, width: size, height: size };
  }
  return rects;
}

export interface WalkResult {
  /** 144×192。「$」付きファイルの中身 */
  sheet: RgbaImage;
  /** cells[行][列]。各48×48 */
  cells: RgbaImage[][];
  palette: number[];
}

export function convertWalk(
  images: WalkImages,
  settings: WalkSettings,
  eyes: Partial<Record<WalkKey, RgbaImage>> = {},
): WalkResult {
  const rects = layoutWalk(images, settings.center);
  const dots = CELL_SIZE / settings.coarseness;
  const { frames, palette } = reduceFrames(
    WALK_KEYS.map((key) => ({ image: images[key], eyes: eyes[key], rect: rects[key] })),
    dots,
    dots,
    { ...settings, dither: false },
  );
  const cells = WALK_LAYOUT.map((row) =>
    row.map(({ key, flip }) => {
      const cell = enlarge(frames[WALK_KEYS.indexOf(key)], settings.coarseness);
      return flip ? flipHorizontal(cell) : cell;
    }),
  );
  const sheet = createImage(CELL_SIZE * 3, CELL_SIZE * 4);
  cells.forEach((row, y) => row.forEach((cell, x) => blit(sheet, cell, x * CELL_SIZE, y * CELL_SIZE)));
  return { sheet, cells, palette };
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
