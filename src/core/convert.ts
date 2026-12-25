import { labDistanceSq, rgbToOklab } from './color';
import { downscale, type DownscaleMethod } from './downscale';
import type { Rect, RgbaImage } from './image';
import { addToHistogram, applyPalette, extractPalette, type Histogram } from './palette';

/** 体の1ドットは、半分以上塗られていれば不透明にする */
export const BODY_COVERAGE = 0.5;

/** 目レイヤーに割り当てる最大色数 */
export const MAX_EYE_COLORS = 4;

/** OKLabでの距離がこれより近い色は、見分けがつかないとみなす */
const SAME_COLOR = 0.01;

/**
 * 見分けのつかない色を、よく使う色のほうへまとめる。
 * 元の絵の輪郭のにじみなどで、ほぼ同じ色が何色もパレットに並ぶのを防ぐ。
 */
function mergeSimilar(palette: readonly number[], hist: Histogram): number[] {
  const kept: number[] = [];
  for (const color of [...palette].sort((a, b) => (hist.get(b) ?? 0) - (hist.get(a) ?? 0))) {
    const lab = rgbToOklab(color);
    if (kept.every((k) => labDistanceSq(rgbToOklab(k), lab) >= SAME_COLOR ** 2)) kept.push(color);
  }
  return kept;
}

export interface SourceFrame {
  image: RgbaImage;
  /** 目だけを描いた、image と同じ大きさの透過画像 */
  eyes?: RgbaImage;
  rect: Rect;
}

export interface ReduceSettings {
  method: DownscaleMethod;
  colors: number;
  dither: boolean;
  /** 目の1ドットを残すのに必要な、塗られた割合（0〜1）。小さいほど残りやすい */
  eyeCoverage: number;
}

export interface ReducedFrames {
  frames: RgbaImage[];
  palette: number[];
}

/**
 * 複数の絵を同じドット数に縮小し、共通のパレットに減色する。
 * 目レイヤーがあれば体とは別に縮小して上に重ね、パレットにも目の色の枠を確保する。
 */
export function reduceFrames(
  sources: readonly SourceFrame[],
  dotsWidth: number,
  dotsHeight: number,
  { method, colors, dither, eyeCoverage }: ReduceSettings,
): ReducedFrames {
  const bodyColors: Histogram = new Map();
  const eyeColors: Histogram = new Map();

  const layers = sources.map(({ image, eyes, rect }) => {
    if (eyes && (eyes.width !== image.width || eyes.height !== image.height)) {
      throw new Error(
        `目レイヤーの大きさ（${eyes.width}×${eyes.height}）が元絵（${image.width}×${image.height}）と違います。`,
      );
    }
    const dots = downscale(image, rect, dotsWidth, dotsHeight, { method, coverage: BODY_COVERAGE });
    const eyeMask = new Uint8Array(dotsWidth * dotsHeight);
    if (eyes) {
      const eyeDots = downscale(eyes, rect, dotsWidth, dotsHeight, { method, coverage: eyeCoverage });
      for (let p = 0; p < eyeMask.length; p++) {
        if (eyeDots.data[p * 4 + 3] === 0) continue;
        eyeMask[p] = 1;
        dots.data.set(eyeDots.data.subarray(p * 4, p * 4 + 4), p * 4);
      }
    }
    addToHistogram(bodyColors, dots, (p) => eyeMask[p] === 0);
    addToHistogram(eyeColors, dots, (p) => eyeMask[p] === 1);
    return { dots, eyeMask };
  });

  const eyePalette = mergeSimilar(
    extractPalette(eyeColors, Math.min(MAX_EYE_COLORS, Math.floor(colors / 4))),
    eyeColors,
  );
  const bodyPalette = mergeSimilar(extractPalette(bodyColors, colors - eyePalette.length), bodyColors);
  const palette = [...new Set([...eyePalette, ...bodyPalette])];
  return {
    frames: layers.map(({ dots, eyeMask }) => applyPalette(dots, palette, dither, eyeMask)),
    palette,
  };
}
