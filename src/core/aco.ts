export const toHex = (rgb: number) => `#${rgb.toString(16).padStart(6, '0')}`;

/**
 * Photoshop のスウォッチ形式（.aco）。CLIP STUDIO PAINT のカラーセットとして読み込める。
 * Photoshop の出力と同じく、名前なしの第1版と、名前付きの第2版を続けて書く。
 */
export function encodeAco(colors: readonly number[]): Uint8Array<ArrayBuffer> {
  const bytes: number[] = [];
  const u16 = (v: number) => bytes.push(v >> 8, v & 255);
  for (const version of [1, 2]) {
    u16(version);
    u16(colors.length);
    for (const rgb of colors) {
      u16(0); // RGB
      for (const shift of [16, 8, 0]) u16(((rgb >> shift) & 255) * 257);
      u16(0);
      if (version === 1) continue;
      const name = toHex(rgb);
      u16(0);
      u16(name.length + 1);
      for (const c of name) u16(c.charCodeAt(0));
      u16(0);
    }
  }
  return new Uint8Array(bytes);
}
