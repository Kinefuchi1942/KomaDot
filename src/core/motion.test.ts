import { describe, expect, it } from 'vitest';
import { createImage, enlarge, type RgbaImage } from './image';
import { convertBase, defaultLines, generateMotion, motionSheet, readBase, type PartLines } from './motion';

function fill(img: RgbaImage, x: number, y: number, w: number, h: number, rgb: number, a = 255): RgbaImage {
  for (let py = y; py < y + h; py++)
    for (let px = x; px < x + w; px++)
      img.data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, a], (py * img.width + px) * 4);
  return img;
}
function at(img: RgbaImage, x: number, y: number): number | null {
  const [r, g, b, a] = img.data.subarray((y * img.width + x) * 4);
  return a === 0 ? null : (r << 16) | (g << 8) | b;
}

const [HEAD, BODY, ARM, HAND, LEG_L, LEG_R] = [0x111111, 0x222222, 0x333333, 0x444444, 0x555555, 0x666666];
/** 頭 y0〜28、体と腕 y29〜38、足 y39〜47 */
function doll(): RgbaImage {
  const img = createImage(48, 48);
  fill(img, 12, 0, 24, 29, HEAD);
  fill(img, 18, 29, 12, 10, BODY);
  for (const x of [14, 30]) {
    fill(img, x, 29, 4, 9, ARM);
    fill(img, x, 38, 4, 1, HAND);
  }
  fill(img, 18, 39, 6, 9, LEG_L);
  fill(img, 24, 39, 6, 9, LEG_R);
  return img;
}
const lines: PartLines = { neck: 29, waist: 39, hand: 39, torsoLeft: 18, torsoRight: 30, center: 24 };
const settings = { bob: 1, lift: 2, swing: 1 };

describe('motion', () => {
  it('待機は、足を動かさずに頭、体の順に沈む', () => {
    const [a, b, c] = generateMotion(doll(), lines, 'idle', settings).map((f) => f.dots);
    expect(a).toEqual(doll());
    expect([at(b, 20, 0), at(b, 20, 29), at(b, 20, 38)]).toEqual([null, HEAD, BODY]);
    expect([at(c, 20, 0), at(c, 20, 29), at(c, 20, 39), at(c, 20, 40)]).toEqual([null, HEAD, BODY, LEG_L]);
    expect(at(c, 20, 47)).toBe(LEG_L);
  });
  it('足踏みは、左右の足を交互に上げ、反対側の腕を上げる', () => {
    const [a, b, c] = generateMotion(doll(), lines, 'step', settings).map((f) => f.dots);
    expect(b).toEqual(doll());
    expect([at(a, 20, 45), at(a, 20, 46), at(a, 26, 47)]).toEqual([LEG_L, null, LEG_R]);
    expect([at(c, 26, 45), at(c, 26, 46), at(c, 20, 47)]).toEqual([LEG_R, null, LEG_L]);
    expect([at(a, 15, 40), at(a, 31, 38)]).toEqual([HAND, HAND]);
    expect([at(c, 15, 38), at(c, 31, 40)]).toEqual([HAND, HAND]);
  });
  it('肩が離れたすき間を腕の色で埋め、手直しの目印を付ける', () => {
    const [a] = generateMotion(doll(), lines, 'step', { bob: 0, lift: 0, swing: 2 });
    for (const y of [29, 30]) {
      expect(at(a.dots, 15, y)).toBe(ARM);
      expect(a.repairs[y * 48 + 15]).toBe(1);
    }
    expect(a.repairs[31 * 48 + 15]).toBe(0);
  });
  it('囲まれた穴に目印を付け、足の下は穴とみなさない', () => {
    // 肩の内側だけ頭とつながっていない絵。腕が下がると、内側に穴が開く
    const img = fill(doll(), 15, 29, 3, 1, 0, 0);
    const [a] = generateMotion(img, lines, 'step', { bob: 0, lift: 2, swing: 2 });
    expect(at(a.dots, 16, 30)).toBeNull();
    expect(a.repairs[30 * 48 + 16]).toBe(1);
    expect(at(a.dots, 20, 47)).toBeNull();
    expect(a.repairs[47 * 48 + 20]).toBe(0);
  });
  it('色を増やさず、どの設定でも半透明を作らない', () => {
    for (const motion of ['idle', 'step'] as const)
      for (const n of [0, 1, 2, 3])
        for (const { dots } of generateMotion(doll(), lines, motion, { bob: n, lift: n, swing: n }))
          for (let y = 0; y < 48; y++)
            for (let x = 0; x < 48; x++) {
              expect([null, HEAD, BODY, ARM, HAND, LEG_L, LEG_R]).toContain(at(dots, x, y));
              expect([0, 255]).toContain(dots.data[(y * 48 + x) * 4 + 3]);
            }
  });
  it('境目の初期値は、頭・体・足の順に並ぶ', () => {
    const d = defaultLines(doll());
    expect(d.neck).toBeLessThan(d.waist);
    expect(d.torsoLeft).toBeLessThan(d.center);
    expect(d.center).toBeLessThan(d.torsoRight);
    expect(d.center).toBe(24);
  });
  it('48×48のドット絵は色を変えずに読み、2倍なら24×24に戻す', () => {
    expect(readBase(doll())).toEqual({ dots: doll(), coarseness: 1 });
    const small = fill(createImage(24, 24), 3, 5, 7, 9, 0x123456);
    expect(readBase(enlarge(small, 2))).toEqual({ dots: small, coarseness: 2 });
    expect(() => readBase(createImage(48, 48))).toThrow('透明');
    expect(() => readBase(createImage(40, 48))).toThrow('48×48');
  });
  it('イラストは足元を下端に合わせて変換する', () => {
    const img = fill(createImage(300, 300), 100, 50, 100, 200, 0xaa3311);
    const { dots } = convertBase(img, {
      coarseness: 1, colors: 16, method: 'dominant', center: 'canvas', eyeCoverage: 0.25,
    });
    expect([at(dots, 24, 0), at(dots, 24, 47), at(dots, 2, 24)]).toEqual([0xaa3311, 0xaa3311, null]);
  });
  it('シートは横3コマ。4行なら144×192', () => {
    const frames = generateMotion(doll(), lines, 'step', settings).map((f) => f.dots);
    const sheet = motionSheet(frames, 1, 4);
    expect([sheet.width, sheet.height]).toEqual([144, 192]);
    expect(at(sheet, 48 + 20, 144 + 47)).toBe(LEG_L);
    expect(motionSheet(frames, 1).height).toBe(48);
  });
});
