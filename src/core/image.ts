/** 画面（DOM）に依存しない RGBA 画像。ImageData と同じ並び。 */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** 元絵の座標での範囲。小数や、画像の外にはみ出す値も許す。 */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function createImage(width: number, height: number): RgbaImage {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

/** 不透明度が minAlpha 以上の画素を囲む範囲。1つもなければ null。 */
export function opaqueBounds(img: RgbaImage, minAlpha = 128): Rect | null {
  let left = img.width;
  let top = img.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] < minAlpha) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** 最も大きいかたまりに対し、面積がこの割合に満たない離れた点は、消し残しとみなす */
const SPECK_RATIO = 0.002;

/**
 * 消し残しのような小さく離れた点を除いて、絵を囲む範囲を求める。なければ null。
 * 除いた点は範囲の計算で無視するだけで、画像からは消さない。
 */
export function mainBounds(img: RgbaImage, minAlpha = 128): Rect | null {
  const { width, height, data } = img;
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const parts: { area: number; left: number; top: number; right: number; bottom: number }[] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || data[start * 4 + 3] < minAlpha) continue;
    const part = { area: 0, left: width, top: height, right: -1, bottom: -1 };
    seen[start] = 1;
    stack.push(start);
    while (stack.length > 0) {
      const p = stack.pop()!;
      const x = p % width;
      const y = (p - x) / width;
      part.area++;
      if (x < part.left) part.left = x;
      if (x > part.right) part.right = x;
      if (y < part.top) part.top = y;
      if (y > part.bottom) part.bottom = y;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const n = ny * width + nx;
          if (seen[n] || data[n * 4 + 3] < minAlpha) continue;
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    parts.push(part);
  }
  if (parts.length === 0) return null;
  const largest = parts.reduce((max, p) => Math.max(max, p.area), 0);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (const p of parts) {
    if (p.area < largest * SPECK_RATIO) continue;
    left = Math.min(left, p.left);
    top = Math.min(top, p.top);
    right = Math.max(right, p.right);
    bottom = Math.max(bottom, p.bottom);
  }
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** 四隅がすべて不透明なら、背景が塗られているとみなす。 */
export function hasFilledBackground({ width, height, data }: RgbaImage): boolean {
  const corners = [0, width - 1, (height - 1) * width, height * width - 1];
  return corners.every((p) => data[p * 4 + 3] >= 128);
}

export function flipHorizontal(img: RgbaImage): RgbaImage {
  const out = createImage(img.width, img.height);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const s = (y * img.width + x) * 4;
      const d = (y * img.width + (img.width - 1 - x)) * 4;
      out.data.set(img.data.subarray(s, s + 4), d);
    }
  }
  return out;
}

/** 1ドットを factor×factor に拡大する（補間なし）。 */
export function enlarge(img: RgbaImage, factor: number): RgbaImage {
  const out = createImage(img.width * factor, img.height * factor);
  for (let y = 0; y < out.height; y++) {
    const sy = Math.floor(y / factor);
    for (let x = 0; x < out.width; x++) {
      const s = (sy * img.width + Math.floor(x / factor)) * 4;
      out.data.set(img.data.subarray(s, s + 4), (y * out.width + x) * 4);
    }
  }
  return out;
}

/** src を dest の (dx, dy) にそのまま写す（透明も上書き）。 */
export function blit(dest: RgbaImage, src: RgbaImage, dx: number, dy: number): void {
  for (let y = 0; y < src.height; y++) {
    const row = src.data.subarray(y * src.width * 4, (y + 1) * src.width * 4);
    dest.data.set(row, ((dy + y) * dest.width + dx) * 4);
  }
}

/** 白地に重ねて不透明にする。 */
export function flattenOnWhite(img: RgbaImage): RgbaImage {
  const out = createImage(img.width, img.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const a = img.data[i + 3] / 255;
    for (let c = 0; c < 3; c++) out.data[i + c] = img.data[i + c] * a + 255 * (1 - a);
    out.data[i + 3] = 255;
  }
  return out;
}
