import { reduceFrames, type ReduceSettings } from './convert';
import { blit, createImage, enlarge, flattenOnWhite, opaqueBounds, type Rect, type RgbaImage } from './image';

/** MZ の標準画面サイズ。スチルの出力サイズの初期値 */
export const SCREEN_WIDTH = 816;
export const SCREEN_HEIGHT = 624;

/** portrait = 立ち絵（透過）、still = スチル（不透過） */
export type StillKind = 'portrait' | 'still';

/** スチルの出力サイズとして選べる、1辺の画素数 */
export const MIN_OUTPUT = 16;
export const MAX_OUTPUT = 4096;

/**
 * スチルで、元絵のうちドット化する範囲。縦横比は出力サイズで決まるため、中心と大きさだけを持つ。
 * 出力サイズや粗さを変えても、そのまま使える。
 */
export interface StillRange {
  /** 範囲の中心。元絵の幅・高さに対する割合（0〜1） */
  cx: number;
  cy: number;
  /** 元絵に収まる最大の範囲を1とした大きさ */
  size: number;
}

export const FULL_RANGE: StillRange = { cx: 0.5, cy: 0.5, size: 1 };
export const MIN_RANGE_SIZE = 0.05;

export interface StillSettings extends ReduceSettings {
  kind: StillKind;
  /** 1ドットを何画素四方で表示するか */
  coarseness: number;
  /** 出力サイズ（画素）。スチルだけで使う */
  width: number;
  height: number;
  /** スチルだけで使う */
  range: StillRange;
}

export type LayoutSettings = Pick<StillSettings, 'kind' | 'coarseness' | 'width' | 'height' | 'range'>;

export interface StillLayout {
  /** 元絵のうち出力に使う範囲 */
  rect: Rect;
  dotsWidth: number;
  dotsHeight: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function layoutStill(src: RgbaImage, settings: LayoutSettings): StillLayout {
  return settings.kind === 'portrait' ? layoutPortrait(src, settings.coarseness) : layoutScreen(src, settings);
}

/** 余白を除いて高さ624以内に収める。元絵より大きくはしない。 */
function layoutPortrait(src: RgbaImage, coarseness: number): StillLayout {
  const area = opaqueBounds(src);
  if (!area) throw new Error('絵が見つかりません。全体が透明の画像です。');
  const scale = Math.min(1, SCREEN_HEIGHT / area.height);
  // 端が欠けないよう切り上げ、上限を超えるときだけ切り捨てる。1e-6 は小数の誤差対策
  const round = (v: number) => Math.max(1, Math.ceil((v * scale) / coarseness - 1e-6));
  const dotsWidth = round(area.width);
  const dotsHeight = Math.min(Math.floor(SCREEN_HEIGHT / coarseness), round(area.height));
  const width = (dotsWidth * coarseness) / scale;
  const height = (dotsHeight * coarseness) / scale;
  return {
    rect: {
      x: area.x + (area.width - width) / 2,
      y: area.y + (area.height - height) / 2,
      width,
      height,
    },
    dotsWidth,
    dotsHeight,
  };
}

/** 指定の出力サイズを、選んだ範囲で埋める。粗さで割り切れない端数は切り捨てる。範囲は元絵からはみ出さない。 */
function layoutScreen(src: RgbaImage, { coarseness, width, height, range }: LayoutSettings): StillLayout {
  const dotsWidth = Math.max(1, Math.floor(width / coarseness));
  const dotsHeight = Math.max(1, Math.floor(height / coarseness));
  const cell = Math.min(src.width / dotsWidth, src.height / dotsHeight) * range.size;
  const w = dotsWidth * cell;
  const h = dotsHeight * cell;
  return {
    rect: {
      x: clamp(range.cx * src.width - w / 2, 0, Math.max(0, src.width - w)),
      y: clamp(range.cy * src.height - h / 2, 0, Math.max(0, src.height - h)),
      width: w,
      height: h,
    },
    dotsWidth,
    dotsHeight,
  };
}

/** 元絵の座標での範囲を、StillRange に直す。rect の縦横比は出力と同じであること */
function rangeOf(src: RgbaImage, rect: Rect): StillRange {
  return {
    cx: (rect.x + rect.width / 2) / src.width,
    cy: (rect.y + rect.height / 2) / src.height,
    size: Math.min(1, Math.max(rect.width / src.width, rect.height / src.height)),
  };
}

/** 範囲を元絵の画素数だけ動かす。端で止まる。 */
export function moveRange(src: RgbaImage, rect: Rect, dx: number, dy: number): StillRange {
  return rangeOf(src, {
    ...rect,
    x: clamp(rect.x + dx, 0, Math.max(0, src.width - rect.width)),
    y: clamp(rect.y + dy, 0, Math.max(0, src.height - rect.height)),
  });
}

/** 範囲の角 (right, bottom) を (x, y) まで動かす。向かいの角は固定し、縦横比を保つ。 */
export function resizeRange(
  src: RgbaImage, rect: Rect, right: boolean, bottom: boolean, x: number, y: number,
): StillRange {
  const ax = right ? rect.x : rect.x + rect.width;
  const ay = bottom ? rect.y : rect.y + rect.height;
  const aspect = rect.width / rect.height;
  const wanted = Math.max(right ? x - ax : ax - x, (bottom ? y - ay : ay - y) * aspect);
  const room = Math.min(right ? src.width - ax : ax, (bottom ? src.height - ay : ay) * aspect);
  const min = Math.min(src.width, src.height * aspect) * MIN_RANGE_SIZE;
  const width = Math.max(min, Math.min(room, wanted));
  const height = width / aspect;
  return rangeOf(src, { x: right ? ax : ax - width, y: bottom ? ay : ay - height, width, height });
}

export interface StillResult extends StillLayout {
  /** 拡大前。1ドット＝1画素 */
  dots: RgbaImage;
  palette: number[];
}

export function convertStill(src: RgbaImage, settings: StillSettings, eyes?: RgbaImage): StillResult {
  const layout = layoutStill(src, settings);
  const image = settings.kind === 'still' ? flattenOnWhite(src) : src;
  const { frames, palette } = reduceFrames(
    [{ image, eyes, rect: layout.rect }],
    layout.dotsWidth,
    layout.dotsHeight,
    settings,
  );
  return { ...layout, dots: frames[0], palette };
}

/** MZ の標準のメッセージ枠（4行）。画面の端から4画素離れている */
export const MESSAGE_BOX = { x: 4, width: 808, height: 176 } as const;
export type MessagePosition = 'top' | 'middle' | 'bottom';
const MESSAGE_Y: Record<MessagePosition, number> = { top: 4, middle: 224, bottom: 444 };
export const messageY = (position: MessagePosition) => MESSAGE_Y[position];

export interface PortraitPlace {
  horizontal: 'left' | 'center' | 'right';
  /** bottom = 画面の下端、above = 下のメッセージ枠のすぐ上 */
  vertical: 'bottom' | 'above';
}

/** ゲーム画面での左上の座標。スチルは中央に置く。はみ出すときは負にもなる。 */
export function placeOnScreen(width: number, height: number, kind: StillKind, place: PortraitPlace): { x: number; y: number } {
  const room = SCREEN_WIDTH - width;
  const center = Math.floor(room / 2);
  if (kind === 'still') return { x: center, y: Math.floor((SCREEN_HEIGHT - height) / 2) };
  return {
    x: { left: 0, center, right: room }[place.horizontal],
    y: (place.vertical === 'above' ? MESSAGE_Y.bottom : SCREEN_HEIGHT) - height,
  };
}

/** 本人のドットを、補間なしでゲーム用の大きさにする。色は変えない。 */
export function exportStill(dots: RgbaImage, coarseness: number): RgbaImage {
  const width = dots.width * coarseness;
  const height = dots.height * coarseness;
  if (width > MAX_OUTPUT || height > MAX_OUTPUT) {
    throw new Error(`${width}×${height}は大きすぎて保存できません（1辺${MAX_OUTPUT}まで）。粗さを確かめてください。`);
  }
  return enlarge(dots, coarseness);
}

/** すでに拡大してある絵なら、その倍率（2〜4）。そうでなければ1。 */
export function enlargedBy({ width, height, data }: RgbaImage): number {
  const pixels = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const colorAt = (p: number) => (data[p * 4 + 3] === 0 ? 0 : pixels[p]);
  const isUniform = (n: number) => {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (colorAt(y * width + x) !== colorAt((y - (y % n)) * width + x - (x % n))) return false;
      }
    }
    return true;
  };
  return [4, 3, 2].find((n) => width % n === 0 && height % n === 0 && isUniform(n)) ?? 1;
}

/** 大きさの違う絵を比べるため、下端と左右の中央をそろえて透明な余白を足す。 */
export function padTo(img: RgbaImage, width: number, height: number): RgbaImage {
  if (img.width === width && img.height === height) return img;
  const out = createImage(width, height);
  blit(out, img, Math.floor((width - img.width) / 2), height - img.height);
  return out;
}
