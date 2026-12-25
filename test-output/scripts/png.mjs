import zlib from 'node:zlib';
import fs from 'node:fs';
const crc = (b) => zlib.crc32(b);
function chunk(type, data) {
  const t = Buffer.from(type, 'latin1'), out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); t.copy(out, 4); data.copy(out, 8);
  out.writeUInt32BE(crc(Buffer.concat([t, data])), 8 + data.length); return out;
}
function wrap(w, h, depth, type, raw, extra = []) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = depth; ihdr[9] = type;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), ...extra, chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
export function encode({ width: w, height: h, data }, depth = 8) {
  const bpp = depth === 16 ? 8 : 4, raw = Buffer.alloc(h * (1 + w * bpp));
  for (let y = 0; y < h; y++) for (let i = 0; i < w * 4; i++) {
    const v = data[y * w * 4 + i], o = y * (1 + w * bpp) + 1;
    if (depth === 16) { raw[o + i * 2] = v; raw[o + i * 2 + 1] = v; } else raw[o + i] = v;
  }
  return wrap(w, h, depth, 6, raw);
}
export function encodeIndexed({ width: w, height: h, data }) {
  const map = new Map(), raw = Buffer.alloc(h * (1 + w));
  for (let p = 0; p < w * h; p++) {
    const a = data[p * 4 + 3], k = a ? data.slice(p * 4, p * 4 + 4).join() : '0,0,0,0';
    if (!map.has(k)) map.set(k, map.size);
    raw[Math.floor(p / w) * (1 + w) + 1 + (p % w)] = map.get(k);
  }
  if (map.size > 256) throw new Error('colors ' + map.size);
  const cs = [...map.keys()].map((k) => k.split(',').map(Number));
  return wrap(w, h, 8, 3, raw, [chunk('PLTE', Buffer.from(cs.flatMap((c) => c.slice(0, 3)))), chunk('tRNS', Buffer.from(cs.map((c) => c[3])))]);
}
export function decode(file) {
  const b = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  let p = 8, w, h, type, depth; const idat = [];
  while (p < b.length) {
    const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; }
    if (t === 'IDAT') idat.push(d);
    p += 12 + n;
  }
  if (depth !== 8 || (type !== 6 && type !== 2)) throw new Error(`unsupported ${depth}/${type}`);
  const c = type === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(idat)), s = w * c, cur = new Uint8Array(h * s);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (s + 1)];
    for (let i = 0; i < s; i++) {
      const x = raw[y * (s + 1) + 1 + i], L = i >= c ? cur[y * s + i - c] : 0, U = y ? cur[(y - 1) * s + i] : 0, UL = y && i >= c ? cur[(y - 1) * s + i - c] : 0;
      let pr = 0;
      if (f === 1) pr = L; else if (f === 2) pr = U; else if (f === 3) pr = (L + U) >> 1;
      else if (f === 4) { const q = L + U - UL, a = Math.abs(q - L), bb = Math.abs(q - U), cc = Math.abs(q - UL); pr = a <= bb && a <= cc ? L : bb <= cc ? U : UL; }
      cur[y * s + i] = x + pr;
    }
  }
  const data = new Uint8ClampedArray(w * h * 4);
  for (let q = 0; q < w * h; q++) { for (let k = 0; k < 3; k++) data[q * 4 + k] = cur[q * c + k]; data[q * 4 + 3] = c === 4 ? cur[q * 4 + 3] : 255; }
  return { width: w, height: h, data };
}
