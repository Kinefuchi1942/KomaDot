import { linearToSrgb, srgbToLinear } from './color';
import { createImage, type Rect, type RgbaImage } from './image';

/** dominant = 最も多い色、average = 平均色 */
export type DownscaleMethod = 'dominant' | 'average';

export interface DownscaleOptions {
  method: DownscaleMethod;
  /** 1ドットの範囲のうち、この割合以上が塗られていれば不透明にする（0〜1） */
  coverage: number;
}

/** 各チャンネル16段階で近い色をまとめる。完全一致で数えると、にじみのある絵で票が割れるため。 */
const BINS = 16 ** 3;

/** 区間 [from, to) に中心が入る画素の範囲。1つもなければ最寄りの1画素。 */
function pixelSpan(from: number, to: number): [number, number] {
  const start = Math.ceil(from - 0.5);
  const end = Math.ceil(to - 0.5);
  if (end > start) return [start, end];
  const nearest = Math.floor((from + to) / 2);
  return [nearest, nearest + 1];
}

/**
 * 元絵の rect の範囲を outWidth×outHeight ドットに縮小する。
 * 結果の不透明度は 0 か 255 だけになる。画像の外は透明として数える。
 */
export function downscale(
  src: RgbaImage,
  rect: Rect,
  outWidth: number,
  outHeight: number,
  { method, coverage }: DownscaleOptions,
): RgbaImage {
  const out = createImage(outWidth, outHeight);
  const { data, width, height } = src;
  const weight = new Float64Array(BINS);
  const sumR = new Float64Array(BINS);
  const sumG = new Float64Array(BINS);
  const sumB = new Float64Array(BINS);
  const used: number[] = [];
  const cellW = rect.width / outWidth;
  const cellH = rect.height / outHeight;

  for (let oy = 0; oy < outHeight; oy++) {
    const [y0, y1] = pixelSpan(rect.y + oy * cellH, rect.y + (oy + 1) * cellH);
    for (let ox = 0; ox < outWidth; ox++) {
      const [x0, x1] = pixelSpan(rect.x + ox * cellW, rect.x + (ox + 1) * cellW);
      let total = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) {
        for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) {
          const i = (y * width + x) * 4;
          const a = data[i + 3];
          if (a === 0) continue;
          total += a;
          if (method === 'average') {
            r += srgbToLinear(data[i]) * a;
            g += srgbToLinear(data[i + 1]) * a;
            b += srgbToLinear(data[i + 2]) * a;
          } else {
            const bin = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
            if (weight[bin] === 0) used.push(bin);
            weight[bin] += a;
            sumR[bin] += data[i] * a;
            sumG[bin] += data[i + 1] * a;
            sumB[bin] += data[i + 2] * a;
          }
        }
      }

      const filled = total / (255 * (x1 - x0) * (y1 - y0));
      if (total > 0 && filled >= coverage) {
        const o = (oy * outWidth + ox) * 4;
        if (method === 'average') {
          out.data[o] = linearToSrgb(r / total);
          out.data[o + 1] = linearToSrgb(g / total);
          out.data[o + 2] = linearToSrgb(b / total);
        } else {
          let best = used[0];
          for (const bin of used) if (weight[bin] > weight[best]) best = bin;
          out.data[o] = Math.round(sumR[best] / weight[best]);
          out.data[o + 1] = Math.round(sumG[best] / weight[best]);
          out.data[o + 2] = Math.round(sumB[best] / weight[best]);
        }
        out.data[o + 3] = 255;
      }
      for (const bin of used) weight[bin] = sumR[bin] = sumG[bin] = sumB[bin] = 0;
      used.length = 0;
    }
  }
  return out;
}
