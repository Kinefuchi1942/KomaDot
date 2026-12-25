import type { RgbaImage } from './image';

/** 色番号の列を、GIF の可変長 LZW で圧縮する */
function lzw(indexes: Uint8Array, minBits: number): number[] {
  const clear = 1 << minBits;
  const out: number[] = [];
  let buffer = 0;
  let filled = 0;
  let bits = minBits + 1;
  let next = clear + 2;
  let table = new Map<number, number>();
  const write = (code: number) => {
    buffer |= code << filled;
    filled += bits;
    while (filled >= 8) {
      out.push(buffer & 255);
      buffer >>>= 8;
      filled -= 8;
    }
  };
  write(clear);
  let prefix = indexes[0];
  for (let i = 1; i < indexes.length; i++) {
    const key = (prefix << 8) | indexes[i];
    const known = table.get(key);
    if (known !== undefined) {
      prefix = known;
      continue;
    }
    write(prefix);
    if (next < 4096) {
      if (next === 1 << bits) bits++;
      table.set(key, next++);
    } else {
      write(clear);
      table = new Map();
      bits = minBits + 1;
      next = clear + 2;
    }
    prefix = indexes[i];
  }
  write(prefix);
  // 最後の色を受け取った側の表が1つ増え、桁が変わる場合がある
  if (next === 1 << bits && bits < 12) bits++;
  write(clear + 1);
  if (filled > 0) out.push(buffer & 255);
  return out;
}

/** 繰り返し再生する GIF。全コマ同じ大きさで、色は palette 内か透明に限る（255色まで） */
export function encodeGif(frames: readonly RgbaImage[], palette: readonly number[], delayMs: number): Uint8Array<ArrayBuffer> {
  const { width, height } = frames[0];
  const transparent = palette.length;
  if (transparent > 255) throw new Error('GIFにできる色数を超えています。');
  const minBits = Math.max(2, Math.ceil(Math.log2(palette.length + 1)));
  const lookup = new Map(palette.map((c, i) => [c, i]));
  const bytes: number[] = [];
  const u16 = (v: number) => bytes.push(v & 255, v >> 8);
  const text = (s: string) => bytes.push(...[...s].map((c) => c.charCodeAt(0)));

  text('GIF89a');
  u16(width);
  u16(height);
  bytes.push(0x80 | (minBits - 1), transparent, 0);
  for (let i = 0; i < 1 << minBits; i++) {
    const c = palette[i] ?? 0;
    bytes.push(c >> 16, (c >> 8) & 255, c & 255);
  }
  bytes.push(0x21, 0xff, 11);
  text('NETSCAPE2.0');
  bytes.push(3, 1, 0, 0, 0);

  for (const { data } of frames) {
    const indexes = new Uint8Array(width * height);
    for (let p = 0; p < indexes.length; p++) {
      const i = p * 4;
      indexes[p] =
        data[i + 3] === 0 ? transparent : (lookup.get((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) ?? transparent);
    }
    // 次のコマの前に消す。透明部分に前のコマを残さないため
    bytes.push(0x21, 0xf9, 4, (2 << 2) | 1);
    u16(Math.round(delayMs / 10));
    bytes.push(transparent, 0, 0x2c);
    u16(0);
    u16(0);
    u16(width);
    u16(height);
    bytes.push(0, minBits);
    const packed = lzw(indexes, minBits);
    for (let i = 0; i < packed.length; i += 255) {
      const block = packed.slice(i, i + 255);
      bytes.push(block.length, ...block);
    }
    bytes.push(0);
  }
  bytes.push(0x3b);
  return new Uint8Array(bytes);
}
