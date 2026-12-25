import { describe, expect, it } from 'vitest';
import { convertStill, FULL_RANGE } from '../../src/core/still';
import { FULL_FLIP } from '../../src/core/flip';
import { convertWalk, layoutWalk, WALK_KEYS, type WalkImages, type WalkKey, type WalkSettings } from '../../src/core/walk';
import { downscale } from '../../src/core/downscale';
import { enlarge, opaqueBounds, type RgbaImage } from '../../src/core/image';
// @ts-ignore
import { decode } from './png.mjs';
const I = 'D:/KomaDot/test-output/input/';
const load = (n: string): RgbaImage => decode(`${I}${n}.png`);
const walk = (d: string) => Object.fromEntries(WALK_KEYS.map((k) => [k, load(`${d}/${k}`)])) as Required<WalkImages>;
const walkEyes = () => Object.fromEntries(WALK_KEYS.filter((k) => !k.startsWith('back')).map((k) => [k, load(`walk/${k}-eyes`)])) as Partial<Record<WalkKey, RgbaImage>>;
const base: WalkSettings = { coarseness: 1, colors: 16, method: 'dominant', center: 'canvas', eyeCoverage: 0.25 };

function inspect(img: RgbaImage, c: number) {
  const colors = new Set<number>(), alpha = new Set<number>(); let uneven = 0;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const i = (y * img.width + x) * 4, j = ((y - (y % c)) * img.width + x - (x % c)) * 4;
    alpha.add(img.data[i + 3]);
    if (img.data[i + 3]) colors.add((img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2]);
    for (let k = 0; k < 4; k++) if (img.data[i + k] !== img.data[j + k]) uneven++;
  }
  return { colors: colors.size, alpha: [...alpha].sort((a, b) => a - b), uneven };
}
describe('2-3 全96通り', () => {
  it.each(['portrait', 'still'] as const)('%s', (kind) => {
    const src = load(kind), eyes = kind === 'portrait' ? load('portrait-eyes') : undefined; let n = 0, slow = 0;
    for (const coarseness of [2, 3, 4]) for (const colors of [8, 16, 24, 32, 48, 64, 96, 128]) for (const method of ['dominant', 'average'] as const) for (const dither of [false, true]) {
      const t = performance.now(), r = convertStill(src, { kind, coarseness, colors, method, dither, eyeCoverage: 0.25, width: 816, height: 624, range: FULL_RANGE }, eyes); slow = Math.max(slow, performance.now() - t);
      const image = enlarge(r.dots, coarseness), s = inspect(image, coarseness), id = `${coarseness}/${colors}/${method}/${dither}`;
      expect(s.uneven, id).toBe(0); expect(s.colors, id).toBeLessThanOrEqual(colors);
      expect(s.alpha, id).toEqual(kind === 'still' ? [255] : [0, 255]);
      if (kind === 'still') expect([image.width, image.height], id).toEqual([816, 624]);
      else { expect(image.height, id).toBeLessThanOrEqual(624); expect(Math.abs(image.width / image.height - r.rect.width / r.rect.height), id).toBeLessThan(1e-6); }
      n++;
    }
    console.log(kind, n, '通り 最長', Math.round(slow), 'ms'); expect(n).toBe(96);
  }, 300000);
});
it('3-2 頭の幅と位置が同じ向きのコマで変わらない／枠で切れない', () => {
  for (const coarseness of [1, 2] as const) {
    const cells = convertWalk(walk('walk'), { ...base, coarseness }, walkEyes()).cells.map((row) => row.map((c) => enlarge(c!, coarseness)));
    const heads = cells.map((row) => row.map((c) => { const b = opaqueBounds({ width: 48, height: 26, data: c.data.slice(0, 48 * 26 * 4) })!; return `${b.x}+${b.width} y${b.y}`; }));
    console.log(`粗さ${coarseness}`, JSON.stringify(heads)); for (const h of heads) expect(new Set(h).size).toBe(1);
  }
  const imgs = walk('walk'), rects = layoutWalk(imgs, 'pose'); expect(new Set(Object.values(rects).map((r) => r!.width)).size).toBe(1);
  for (const k of WALK_KEYS) { const b = opaqueBounds(imgs[k])!, r = rects[k]!; expect(b.x >= r.x - 1e-6 && b.y >= r.y - 1e-6 && b.x + b.width <= r.x + r.width + 1e-6 && b.y + b.height <= r.y + r.height + 1e-6).toBe(true); }
});
it('3-5 剣を持つキャラの体の中心', () => {
  const shift = (center: 'pose' | 'canvas') => {
    const { cells } = convertWalk(walk('sword'), { ...base, center, flipRanges: { front: FULL_FLIP } });
    // 顔（肌色）の左右の中心。服は三つ編みで片側が隠れるため使わない
    const mid = (c: RgbaImage) => { let a = 99, b = -1; for (let y = 18; y < 26; y++) for (let x = 0; x < 48; x++) { const i = (y * 48 + x) * 4; if (c.data[i + 3] && c.data[i] > 240 && c.data[i + 1] > 205 && c.data[i + 1] < 235 && c.data[i + 2] < 215) { a = Math.min(a, x); b = Math.max(b, x); } } return (a + b) / 2; };
    return Math.abs(mid(cells[0][0]!) - mid(cells[0][2]!));
  };
  console.log('体のずれ（ドット） pose', shift('pose'), 'canvas', shift('canvas')); expect(shift('canvas')).toBeLessThanOrEqual(1); expect(shift('pose')).toBeGreaterThan(1);
});
it('4-2 残す条件と目のドット数', () => {
  const imgs = walk('walk'), eyes = walkEyes(), rects = layoutWalk(imgs, 'pose');
  for (const n of [48, 24]) {
    const counts = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].map((p) => { const d = downscale(eyes.frontStand!, rects.frontStand!, n, n, { method: 'dominant', coverage: p / 100 }); let c = 0; for (let i = 3; i < d.data.length; i += 4) if (d.data[i]) c++; return c; });
    console.log(`${n}ドット 5〜60%:`, counts.join(' ')); for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]);
  }
});
it('5-3 隅のゴミによる左右の揺れ（記録）', () => {
  const mid = (c: RgbaImage) => { const b = opaqueBounds({ width: 48, height: 26, data: c.data.slice(0, 48 * 26 * 4) })!; return b.x + b.width / 2; };
  for (const d of ['walk', 'speck']) for (const center of ['pose', 'canvas'] as const) { const { cells } = convertWalk(walk(d), { ...base, center, flipRanges: { front: FULL_FLIP } }); console.log(d, center, '頭の中心 左の列/右の列:', mid(cells[0][0]!), mid(cells[0][2]!), ' 揺れ', Math.abs(mid(cells[0][0]!) - mid(cells[0][2]!)), 'ドット'); }
});
