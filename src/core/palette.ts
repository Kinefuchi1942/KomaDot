import { labDistanceSq, oklabToRgb, packRgb, rgbToOklab, type Lab } from './color';
import { createImage, type RgbaImage } from './image';

interface Sample {
  lab: Lab;
  weight: number;
}

/** 色 (0xRRGGBB) ごとの画素数 */
export type Histogram = Map<number, number>;

/** 不透明な画素の色を数える。select を渡すと、true を返した画素だけを数える。 */
export function addToHistogram(
  hist: Histogram,
  img: RgbaImage,
  select: (pixel: number) => boolean = () => true,
): void {
  for (let p = 0; p < img.width * img.height; p++) {
    if (img.data[p * 4 + 3] === 0 || !select(p)) continue;
    const c = packRgb(img.data[p * 4], img.data[p * 4 + 1], img.data[p * 4 + 2]);
    hist.set(c, (hist.get(c) ?? 0) + 1);
  }
}

/** 色が多い絵では、近い色を先にまとめて計算量を抑える。 */
function toSamples(hist: Histogram): Sample[] {
  if (hist.size <= 4096) {
    return [...hist].map(([rgb, weight]) => ({ lab: rgbToOklab(rgb), weight }));
  }
  const bins = new Map<number, [number, number, number, number]>();
  for (const [rgb, weight] of hist) {
    const key = rgb & 0xf8f8f8;
    const lab = rgbToOklab(rgb);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    for (let i = 0; i < 3; i++) bin[i] += lab[i] * weight;
    bin[3] += weight;
    bins.set(key, bin);
  }
  return [...bins.values()].map(([l, a, b, w]) => ({ lab: [l / w, a / w, b / w], weight: w }));
}

/**
 * OKLab 上の k-means で最大 maxColors 色を選ぶ。乱数を使わないので、同じ絵からは同じ結果になる。
 */
export function extractPalette(hist: Histogram, maxColors: number): number[] {
  if (maxColors <= 0 || hist.size === 0) return [];
  if (hist.size <= maxColors) return [...hist.keys()];

  const samples = toSamples(hist);
  let first = samples[0];
  for (const s of samples) if (s.weight > first.weight) first = s;
  const centers: Lab[] = [first.lab];
  const nearest = samples.map((s) => labDistanceSq(s.lab, first.lab));
  while (centers.length < maxColors) {
    // 遠くて面積もある色を次の中心にする。平方根で、小さい面積の色も残りやすくする
    let best = -1;
    let bestScore = 0;
    samples.forEach((s, i) => {
      const score = nearest[i] * Math.sqrt(s.weight);
      if (score > bestScore) [best, bestScore] = [i, score];
    });
    if (best < 0) break;
    const center = samples[best].lab;
    centers.push(center);
    samples.forEach((s, i) => {
      nearest[i] = Math.min(nearest[i], labDistanceSq(s.lab, center));
    });
  }

  for (let round = 0; round < 12; round++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const s of samples) {
      const sum = sums[nearestIndex(s.lab, centers)];
      for (let i = 0; i < 3; i++) sum[i] += s.lab[i] * s.weight;
      sum[3] += s.weight;
    }
    sums.forEach(([l, a, b, w], i) => {
      if (w > 0) centers[i] = [l / w, a / w, b / w];
    });
  }
  return [...new Set(centers.map(oklabToRgb))];
}

function nearestIndex(lab: Lab, colors: readonly Lab[]): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < colors.length; i++) {
    const d = labDistanceSq(lab, colors[i]);
    if (d < bestD) [best, bestD] = [i, d];
  }
  return best;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

interface Mix {
  low: number;
  high: number;
  /** high の色を置く割合 */
  ratio: number;
}

/** 元の色に近く見える2色の組と割合を選ぶ。パレットにある色はそのまま1色になる。 */
function chooseMix(lab: Lab, colors: readonly Lab[]): Mix {
  const a = nearestIndex(lab, colors);
  const base = colors[a];
  const baseError = labDistanceSq(lab, base);
  let best = a;
  let bestT = 0;
  let bestScore = baseError;
  for (let b = 0; b < colors.length; b++) {
    const gap = labDistanceSq(base, colors[b]);
    if (b === a || gap === 0) continue;
    let dot = 0;
    for (let i = 0; i < 3; i++) dot += (lab[i] - base[i]) * (colors[b][i] - base[i]);
    const t = Math.min(0.5, Math.max(0, dot / gap));
    if (t === 0) continue;
    const mixed: Lab = [
      base[0] + (colors[b][0] - base[0]) * t,
      base[1] + (colors[b][1] - base[1]) * t,
      base[2] + (colors[b][2] - base[2]) * t,
    ];
    // 離れた2色を混ぜると点が目立つので、その分を不利にする
    const score = labDistanceSq(lab, mixed) + 0.05 * gap;
    if (score < bestScore) [best, bestT, bestScore] = [b, t, score];
  }
  // 並びを固定し、割合が半分を越える所で模様がずれないようにする
  return a <= best ? { low: a, high: best, ratio: bestT } : { low: best, high: a, ratio: 1 - bestT };
}

/** 全画素をパレットの色に置き換える。noDither に入った画素はディザをかけない。 */
export function applyPalette(
  img: RgbaImage,
  palette: readonly number[],
  dither = false,
  noDither?: Uint8Array,
): RgbaImage {
  const out = createImage(img.width, img.height);
  const labs = palette.map(rgbToOklab);
  const solid = new Map<number, number>();
  const mixes = new Map<number, Mix>();
  for (let p = 0; p < img.width * img.height; p++) {
    const i = p * 4;
    if (img.data[i + 3] === 0) continue;
    const rgb = packRgb(img.data[i], img.data[i + 1], img.data[i + 2]);
    let index: number;
    if (dither && !noDither?.[p]) {
      let mix = mixes.get(rgb);
      if (!mix) mixes.set(rgb, (mix = chooseMix(rgbToOklab(rgb), labs)));
      const x = p % img.width;
      const y = Math.floor(p / img.width);
      const threshold = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
      index = threshold < mix.ratio ? mix.high : mix.low;
    } else {
      let found = solid.get(rgb);
      if (found === undefined) solid.set(rgb, (found = nearestIndex(rgbToOklab(rgb), labs)));
      index = found;
    }
    const color = palette[index];
    out.data[i] = color >> 16;
    out.data[i + 1] = (color >> 8) & 255;
    out.data[i + 2] = color & 255;
    out.data[i + 3] = 255;
  }
  return out;
}
