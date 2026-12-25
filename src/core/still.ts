import { reduceFrames, type ReduceSettings } from './convert';
import { enlarge, flattenOnWhite, opaqueBounds, type Rect, type RgbaImage } from './image';

/** MZ の標準画面サイズ */
export const SCREEN_WIDTH = 816;
export const SCREEN_HEIGHT = 624;

/** portrait = 立ち絵（透過）、still = スチル（不透過） */
export type StillKind = 'portrait' | 'still';

export interface StillSettings extends ReduceSettings {
  kind: StillKind;
  /** 1ドットを何画素四方で表示するか */
  coarseness: number;
}

export interface StillLayout {
  /** 元絵のうち出力に使う範囲 */
  rect: Rect;
  dotsWidth: number;
  dotsHeight: number;
}

/**
 * 立ち絵は余白を除いて高さ624以内に収める。スチルは816×624を埋め、はみ出しを中央基準で切る。
 * どちらも元絵より大きくはしない。
 */
export function layoutStill(src: RgbaImage, kind: StillKind, coarseness: number): StillLayout {
  let area: Rect = { x: 0, y: 0, width: src.width, height: src.height };
  let scale: number;
  let outWidth: number;
  let outHeight: number;
  if (kind === 'portrait') {
    const bounds = opaqueBounds(src);
    if (!bounds) throw new Error('絵が見つかりません。全体が透明の画像です。');
    area = bounds;
    scale = Math.min(1, SCREEN_HEIGHT / area.height);
    outWidth = area.width * scale;
    outHeight = area.height * scale;
  } else {
    scale = Math.min(1, Math.max(SCREEN_WIDTH / area.width, SCREEN_HEIGHT / area.height));
    outWidth = Math.min(SCREEN_WIDTH, area.width * scale);
    outHeight = Math.min(SCREEN_HEIGHT, area.height * scale);
  }
  // 立ち絵は端が欠けないよう切り上げ、上限を超えるときだけ切り捨てる。1e-6 は小数の誤差対策
  const limit = Math.floor(SCREEN_HEIGHT / coarseness);
  const round = (v: number) =>
    Math.max(1, kind === 'portrait' ? Math.ceil(v / coarseness - 1e-6) : Math.floor(v / coarseness + 1e-6));
  const dotsWidth = round(outWidth);
  const dotsHeight = Math.min(limit, round(outHeight));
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

export interface StillResult extends StillLayout {
  /** 拡大前。1ドット＝1画素 */
  dots: RgbaImage;
  image: RgbaImage;
  palette: number[];
}

export function convertStill(src: RgbaImage, settings: StillSettings, eyes?: RgbaImage): StillResult {
  const layout = layoutStill(src, settings.kind, settings.coarseness);
  const image = settings.kind === 'still' ? flattenOnWhite(src) : src;
  const { frames, palette } = reduceFrames(
    [{ image, eyes, rect: layout.rect }],
    layout.dotsWidth,
    layout.dotsHeight,
    settings,
  );
  return { ...layout, dots: frames[0], image: enlarge(frames[0], settings.coarseness), palette };
}
