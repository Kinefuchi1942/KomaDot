import { describe, expect, it } from 'vitest';
import { oklabToRgb, rgbToOklab } from './color';
import { reduceFrames } from './convert';
import { downscale } from './downscale';
import { belowNeck, flipWithin, FULL_FLIP } from './flip';
import { createImage, enlarge, flipHorizontal, hasFilledBackground, mainBounds, opaqueBounds, type RgbaImage } from './image';
import { addToHistogram, applyPalette, extractPalette, type Histogram } from './palette';
import { convertStill, FULL_RANGE, layoutStill, moveRange, resizeRange, type StillSettings } from './still';
import { convertWalk, layoutWalk, walkFileName, WALK_KEYS, type WalkImages, type WalkSettings } from './walk';

function fill(img: RgbaImage, x: number, y: number, w: number, h: number, rgb: number, a = 255): RgbaImage {
  for (let py = y; py < y + h; py++)
    for (let px = x; px < x + w; px++)
      img.data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, a], (py * img.width + px) * 4);
  return img;
}
const solid = (w: number, h: number, rgb: number) => fill(createImage(w, h), 0, 0, w, h, rgb);
/** 色。透明なら null */
function at(img: RgbaImage, x: number, y: number): number | null {
  const [r, g, b, a] = img.data.subarray((y * img.width + x) * 4);
  return a === 0 ? null : (r << 16) | (g << 8) | b;
}
function colorsOf(img: RgbaImage): Set<number> {
  const hist: Histogram = new Map();
  addToHistogram(hist, img);
  return new Set(hist.keys());
}
const alphas = (img: RgbaImage) => new Set(img.data.filter((_, i) => i % 4 === 3));
function gradient(w: number, h: number): RgbaImage {
  const img = createImage(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      img.data.set([(x * 255) / w, (y * 255) / h, ((x + y) * 255) / (w + h), 255], (y * w + x) * 4);
  return img;
}
const whole = (img: RgbaImage) => ({ x: 0, y: 0, width: img.width, height: img.height });

describe('image', () => {
  it('不透明部分の範囲を返し、全部透明なら null', () => {
    expect(opaqueBounds(fill(createImage(10, 10), 2, 3, 4, 5, 0))).toEqual({ x: 2, y: 3, width: 4, height: 5 });
    expect(opaqueBounds(createImage(4, 4))).toBeNull();
  });
  it('小さく離れた点を範囲から除き、離れた大きな部分は残す', () => {
    const img = fill(createImage(200, 200), 60, 40, 80, 120, 0);
    fill(img, 1, 196, 3, 3, 0);
    fill(img, 195, 2, 1, 1, 0);
    expect(mainBounds(img)).toEqual({ x: 60, y: 40, width: 80, height: 120 });
    fill(img, 160, 60, 10, 60, 0);
    expect(mainBounds(img)).toEqual({ x: 60, y: 40, width: 110, height: 120 });
    expect(mainBounds(createImage(5, 5))).toBeNull();
    // 斜めにつながる線は1つのかたまり
    const line = createImage(50, 50);
    for (let i = 0; i < 50; i++) fill(line, i, i, 1, 1, 0);
    expect(mainBounds(line)).toEqual({ x: 0, y: 0, width: 50, height: 50 });
  });
  it('四隅がすべて不透明なときだけ、背景が塗られていると判断する', () => {
    expect(hasFilledBackground(solid(10, 10, 0xffffff))).toBe(true);
    expect(hasFilledBackground(fill(createImage(10, 10), 0, 3, 10, 7, 0))).toBe(false);
  });
  it('左右反転と拡大', () => {
    const img = fill(createImage(2, 1), 0, 0, 1, 1, 0xff0000);
    expect(at(flipHorizontal(img), 1, 0)).toBe(0xff0000);
    expect(at(flipHorizontal(img), 0, 0)).toBeNull();
    const big = enlarge(img, 3);
    expect([big.width, big.height, at(big, 2, 2), at(big, 3, 0)]).toEqual([6, 3, 0xff0000, null]);
  });
});

describe('color', () => {
  it('OKLab と RGB を往復しても変わらない', () => {
    for (const c of [0x000000, 0xffffff, 0xff0000, 0x12ab7f, 0xf0c8a0]) expect(oklabToRgb(rgbToOklab(c))).toBe(c);
  });
});

describe('downscale', () => {
  const mixed = fill(solid(4, 4, 0xffffff), 0, 0, 4, 1, 0x000000);
  it('最も多い色は混ざらず、平均色は中間になる', () => {
    const one = (method: 'dominant' | 'average') =>
      at(downscale(mixed, whole(mixed), 1, 1, { method, coverage: 0.5 }), 0, 0)!;
    expect(one('dominant')).toBe(0xffffff);
    expect(one('average') & 255).toBeGreaterThan(200);
    expect(one('average') & 255).toBeLessThan(255);
  });
  it('わずかに違う色を1票ずつに割らない', () => {
    const img = solid(4, 1, 0x000000);
    fill(img, 1, 0, 1, 1, 0xf1f1f1);
    fill(img, 2, 0, 1, 1, 0xf3f3f3);
    fill(img, 3, 0, 1, 1, 0xf5f5f5);
    expect(at(downscale(img, whole(img), 1, 1, { method: 'dominant', coverage: 0.5 }), 0, 0)).toBe(0xf3f3f3);
  });
  it('塗られた割合で透明か不透明に分け、半透明を残さない', () => {
    const img = createImage(8, 4);
    fill(img, 0, 0, 4, 1, 0xff0000);
    fill(img, 4, 0, 4, 3, 0xff0000);
    const out = downscale(img, whole(img), 2, 1, { method: 'dominant', coverage: 0.5 });
    expect([at(out, 0, 0), at(out, 1, 0)]).toEqual([null, 0xff0000]);
    const half = fill(createImage(4, 4), 0, 0, 4, 4, 0xff0000, 100);
    expect(at(downscale(half, whole(half), 1, 1, { method: 'average', coverage: 0.5 }), 0, 0)).toBeNull();
  });
  it('画像の外にはみ出す範囲は透明になる', () => {
    const img = solid(4, 4, 0x00ff00);
    const out = downscale(img, { x: -4, y: 0, width: 8, height: 4 }, 2, 1, { method: 'dominant', coverage: 0.5 });
    expect([at(out, 0, 0), at(out, 1, 0)]).toEqual([null, 0x00ff00]);
  });
});

describe('palette', () => {
  const src = gradient(80, 80);
  const hist: Histogram = new Map();
  addToHistogram(hist, src);
  it('指定した色数を超えず、同じ絵からは同じ結果になる', () => {
    for (const n of [8, 32, 64]) {
      const p = extractPalette(hist, n);
      expect(p.length).toBeLessThanOrEqual(n);
      expect(p.length).toBeGreaterThan(n / 2);
      expect(extractPalette(hist, n)).toEqual(p);
    }
  });
  it('元の色数が足りていれば色を変えない', () => {
    expect(extractPalette(new Map([[1, 5], [2, 1]]), 8)).toEqual([1, 2]);
  });
  it('ディザの有無によらずパレット内の色だけになる', () => {
    const p = extractPalette(hist, 8);
    for (const dither of [false, true])
      for (const c of colorsOf(applyPalette(src, p, dither))) expect(p).toContain(c);
  });
  it('ディザは中間色だけを2色の点で表し、パレットの色はそのまま残す', () => {
    const p = [0x606060, 0x808080];
    expect(colorsOf(applyPalette(solid(8, 8, 0x707070), p, true)).size).toBe(2);
    expect(colorsOf(applyPalette(solid(8, 8, 0x707070), p, false)).size).toBe(1);
    expect(colorsOf(applyPalette(solid(8, 8, 0x606060), p, true)).size).toBe(1);
  });
});

describe('目レイヤー', () => {
  // 肌の中に、1ドット（8×8）の3分の1ほどしかない青い目
  const face = fill(fill(gradient(64, 64), 8, 8, 24, 24, 0xf0c8a0), 16, 16, 8, 3, 0x2040ff);
  const eyes = fill(createImage(64, 64), 16, 16, 8, 3, 0x2040ff);
  const settings = { method: 'dominant', colors: 8, dither: true, eyeCoverage: 0.25 } as const;
  const run = (e?: RgbaImage, eyeCoverage = 0.25) =>
    reduceFrames([{ image: face, eyes: e, rect: whole(face) }], 8, 8, { ...settings, eyeCoverage });
  it('消えるはずの目が元の色で残り、色数の上限も守る', () => {
    expect(at(run().frames[0], 2, 2)).not.toBe(0x2040ff);
    const kept = run(eyes);
    expect(at(kept.frames[0], 2, 2)).toBe(0x2040ff);
    expect(kept.palette.length).toBeLessThanOrEqual(8);
  });
  it('しきい値を上げると残らない', () => {
    expect(at(run(eyes, 0.5).frames[0], 2, 2)).not.toBe(0x2040ff);
  });
  it('大きさが違えばエラー', () => {
    expect(() => run(createImage(32, 32))).toThrow('目レイヤー');
  });
});

it('見分けのつかない色は、よく使う色にまとめる', () => {
  const img = fill(fill(solid(8, 8, 0x8a4b2f), 0, 0, 8, 1, 0x894b2f), 0, 1, 8, 1, 0xb46a3e);
  const { palette, frames } = reduceFrames([{ image: img, rect: whole(img) }], 8, 8, {
    method: 'dominant', colors: 8, dither: false, eyeCoverage: 0.25,
  });
  expect(palette).toEqual([0x8a4b2f, 0xb46a3e]);
  expect(at(frames[0], 0, 0)).toBe(0x8a4b2f);
});

describe('立ち絵・スチル', () => {
  const base: StillSettings = {
    kind: 'still', coarseness: 3, colors: 64, method: 'average', dither: false, eyeCoverage: 0.25,
    width: 816, height: 624, range: FULL_RANGE,
  };
  it.each([[2, 408, 312], [3, 272, 208], [4, 204, 156]])('スチル %i倍は %i×%i ドット', (c, w, h) => {
    for (const [sw, sh] of [[1632, 1248], [1920, 1080], [1000, 2000]]) {
      const l = layoutStill(createImage(sw, sh), { ...base, coarseness: c });
      expect([l.dotsWidth, l.dotsHeight]).toEqual([w, h]);
      expect(l.rect.x).toBeGreaterThanOrEqual(-1e-6);
      expect(l.rect.y).toBeGreaterThanOrEqual(-1e-6);
    }
  });
  it('スチルは816×624の不透過で、色数と粗さを守る', () => {
    const src = gradient(900, 700);
    fill(src, 0, 0, 100, 100, 0, 0);
    const image = enlarge(convertStill(src, base).dots, 3);
    expect([image.width, image.height]).toEqual([816, 624]);
    expect(alphas(image)).toEqual(new Set([255]));
    expect(colorsOf(image).size).toBeLessThanOrEqual(64);
    for (let y = 0; y < 624; y += 3) for (let x = 0; x < 816; x += 3) if (at(image, x, y) !== at(image, x + 2, y + 2)) throw new Error('粗さが違う');
  });
  it('立ち絵は余白を除き、縦横比を保って高さ624以内。半透明は残らない', () => {
    const src = fill(createImage(1000, 2000), 200, 400, 500, 1250, 0x336699);
    fill(src, 200, 390, 500, 10, 0x336699, 90);
    for (const coarseness of [2, 3, 4]) {
      const image = enlarge(convertStill(src, { ...base, kind: 'portrait', coarseness }).dots, coarseness);
      expect(image.height).toBeLessThanOrEqual(624);
      expect(image.height).toBeGreaterThan(624 - 2 * coarseness);
      expect(Math.abs(image.width / image.height - 0.4)).toBeLessThan(0.01);
      expect([...alphas(image)].every((a) => a === 0 || a === 255)).toBe(true);
    }
  });
  it('立ち絵は元絵より大きくしない', () => {
    const l = layoutStill(solid(300, 200, 0), { ...base, kind: 'portrait', coarseness: 2 });
    expect([l.dotsWidth * 2, l.dotsHeight * 2]).toEqual([300, 200]);
  });
  it('スチルは指定した出力サイズになり、粗さの端数は切り捨てる。元絵が小さくても同じ', () => {
    for (const [sw, sh] of [[2000, 1000], [300, 200]]) {
      const { dots, rect } = convertStill(gradient(sw, sh), { ...base, width: 1000, height: 500 });
      expect([dots.width, dots.height]).toEqual([333, 166]);
      expect(rect.width / rect.height).toBeCloseTo(333 / 166);
      expect(alphas(dots)).toEqual(new Set([255]));
    }
  });
  it('選んだ範囲だけをドット化する', () => {
    const src = fill(solid(800, 400, 0xff0000), 400, 0, 400, 400, 0x0000ff);
    const s = { ...base, width: 300, height: 300 };
    expect(colorsOf(convertStill(src, { ...s, range: { cx: 0.25, cy: 0.5, size: 1 } }).dots)).toEqual(new Set([0xff0000]));
    expect(colorsOf(convertStill(src, { ...s, range: { cx: 0.8, cy: 0.5, size: 0.5 } }).dots)).toEqual(new Set([0x0000ff]));
    const { rect } = layoutStill(src, { ...s, range: { cx: 1, cy: 0, size: 0.5 } });
    expect(rect).toEqual({ x: 600, y: 0, width: 200, height: 200 });
  });
  it('範囲の移動と拡大縮小は、縦横比を保ち、元絵の端で止まる', () => {
    const src = createImage(800, 400);
    const s = { ...base, width: 600, height: 300 };
    const rectOf = (range: StillSettings['range']) => layoutStill(src, { ...s, range }).rect;
    const near = (r: ReturnType<typeof rectOf>, want: number[]) =>
      [r.x, r.y, r.width, r.height].forEach((v, i) => expect(v).toBeCloseTo(want[i]));
    const rect = { x: 200, y: 100, width: 400, height: 200 };
    near(rectOf(moveRange(src, rect, 50, -30)), [250, 70, 400, 200]);
    near(rectOf(moveRange(src, rect, 999, 999)), [400, 200, 400, 200]);
    near(rectOf(resizeRange(src, rect, true, true, 400, 150)), [200, 100, 200, 100]);
    near(rectOf(resizeRange(src, rect, false, false, 400, 200)), [400, 200, 200, 100]);
    near(rectOf(resizeRange(src, rect, true, true, 9999, 9999)), [200, 100, 600, 300]);
    near(rectOf(resizeRange(src, rect, false, true, 9999, 0)), [560, 100, 40, 20]);
  });
  it('全部透明の立ち絵はエラー', () => {
    expect(() => layoutStill(createImage(9, 9), { ...base, kind: 'portrait' })).toThrow('透明');
  });
});

describe('歩行キャラ', () => {
  const BODY: Record<string, number> = {
    frontStand: 0xff0000, frontStep: 0x00ff00, backStand: 0x0000ff, backStep: 0xffff00,
    sideStand: 0xff00ff, sideStep1: 0x00ffff, sideStep2: 0xffffff,
  };
  /** 幅48・高さ96の体。一歩の絵は左足だけ外に出て、左右の違いが分かる */
  function make(dx = 0): Required<WalkImages> {
    return Object.fromEntries(
      WALK_KEYS.map((key) => {
        const img = fill(createImage(192, 192), 72 + dx, 80, 48, 96, BODY[key]);
        if (key.includes('Step')) fill(img, 56 + dx, 160, 16, 16, BODY[key]);
        return [key, img];
      }),
    ) as Required<WalkImages>;
  }
  const settings: WalkSettings = { coarseness: 1, center: 'pose', colors: 16, method: 'dominant', eyeCoverage: 0.25 };

  it('7枚から12コマがツクールの順（下・左・右・上）にそろう', () => {
    const { sheet, cells } = convertWalk(make(), settings);
    expect([sheet.width, sheet.height]).toEqual([144, 192]);
    const grid = [0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => at(sheet, c * 48 + 24, r * 48 + 40)));
    const c = BODY;
    expect(grid).toEqual([
      [c.frontStep, c.frontStand, c.frontStep],
      [c.sideStep1, c.sideStand, c.sideStep2],
      [c.sideStep1, c.sideStand, c.sideStep2],
      [c.backStep, c.backStand, c.backStep],
    ]);
    // 反転で補う5コマ
    expect(cells[0][2]).toEqual(flipWithin(cells[0][0]!, belowNeck(cells[0][1]!)));
    expect(cells[3][2]).toEqual(flipWithin(cells[3][0]!, belowNeck(cells[3][1]!)));
    const full = convertWalk(make(), { ...settings, flipRanges: { front: FULL_FLIP } });
    expect(full.cells[0][2]).toEqual(flipHorizontal(cells[0][0]!));
    expect(full.origins[0][2]!.range).toEqual(FULL_FLIP);
    expect(full.origins[2][0]!.range).toBeNull();
    for (const i of [0, 1, 2]) expect(cells[2][i]).toEqual(flipHorizontal(cells[1][i]!));
    expect(cells[0][2]).not.toEqual(cells[0][0]);
  });
  it('足元は全コマ下端にそろい、足を開いても体は動かない', () => {
    const { cells } = convertWalk(make(), settings);
    for (const cell of cells.flat() as RgbaImage[]) {
      expect(at(cell, 24, 47)).not.toBeNull();
      expect([at(cell, 11, 10), at(cell, 12, 10), at(cell, 35, 10), at(cell, 36, 10)].map((v) => v !== null)).toEqual([false, true, true, false]);
    }
  });
  it('中心の決め方：絵の中央ならずれた絵も中央に、キャンバス中央ならずれを保つ', () => {
    expect(layoutWalk(make(10), 'pose').frontStand!.x).toBe(layoutWalk(make(), 'pose').frontStand!.x + 10);
    const r = layoutWalk(make(10), 'canvas').frontStand!;
    expect(r.x + r.width / 2).toBe(96);
  });
  it('隅に消し残しがあっても、大きさも左右の位置も変わらない', () => {
    const dirty = make();
    for (const key of WALK_KEYS) fill(dirty[key], 2, 187, 3, 3, 0x888888);
    for (const center of ['pose', 'canvas'] as const) {
      expect(layoutWalk(dirty, center)).toEqual(layoutWalk(make(), center));
    }
  });
  it('2倍では24×24ドットになる', () => {
    const { sheet } = convertWalk(make(), { ...settings, coarseness: 2 });
    expect([sheet.width, sheet.height]).toEqual([72, 96]);
  });
  it('全コマが共通パレットに収まり、半透明がない', () => {
    const images = make();
    images.frontStand = fill(gradient(192, 192), 0, 0, 40, 192, 0, 0);
    const { sheet, palette } = convertWalk(images, { ...settings, colors: 8 });
    expect(palette.length).toBeLessThanOrEqual(8);
    for (const c of colorsOf(sheet)) expect(palette).toContain(c);
    expect([...alphas(sheet)].every((a) => a === 0 || a === 255)).toBe(true);
  });
  it('正面の2枚だけで正面の3コマがそろい、ほかは空になる', () => {
    const { frontStand, frontStep } = make();
    const { cells, sheet, origins } = convertWalk({ frontStand, frontStep }, settings);
    expect(cells.map((row) => row.map((c) => c !== null))).toEqual([[true, true, true], ...Array(3).fill([false, false, false])]);
    expect(origins[0][2]).toMatchObject({ key: 'frontStep', flip: true });
    expect([sheet.width, sheet.height, at(sheet, 24, 48 + 40)]).toEqual([144, 192, null]);
    expect(convertWalk({ frontStep }, settings).cells[0].map((c) => c !== null)).toEqual([true, false, true]);
    expect(convertWalk({}, settings).palette).toEqual([]);
  });
  it('大きさ違い・全部透明はエラー', () => {
    expect(() => convertWalk({ ...make(), backStep: solid(10, 10, 0) }, settings)).toThrow('そろえて');
    expect(() => convertWalk({ ...make(), backStep: createImage(192, 192) }, settings)).toThrow('透明');
  });
  it('ファイル名には「$」が1つ付く', () => {
    expect(walkFileName('Hero')).toBe('$Hero.png');
    expect(walkFileName('$Hero.png')).toBe('$Hero.png');
    expect(walkFileName(' a/b ')).toBe('$ab.png');
    expect(walkFileName('')).toBe('$character.png');
  });
});
