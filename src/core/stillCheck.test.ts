import { describe, expect, it } from 'vitest';
import { checkStill } from './check';
import { createImage, enlarge, type RgbaImage } from './image';
import { enlargedBy, exportStill, padTo, placeOnScreen } from './still';

/** 隣り合うドットの色がすべて違う絵 */
function art(width: number, height: number): RgbaImage {
  const img = createImage(width, height);
  for (let i = 0; i < width * height; i++) img.data.set([i & 255, i >> 8, 90, 255], i * 4);
  return img;
}
const texts = (...args: Parameters<typeof checkStill>) => checkStill(...args).map((f) => f.text).join('\n');

describe('立ち絵・スチルの確認', () => {
  it('保存では拡大だけをし、大きすぎれば断る', () => {
    const img = art(5, 7);
    expect(exportStill(img, 1)).toEqual(img);
    expect(exportStill(img, 3)).toEqual(enlarge(img, 3));
    expect(() => exportStill(createImage(1400, 10), 3)).toThrow('大きすぎて');
  });
  it('拡大済みの倍率が分かる', () => {
    expect([1, 2, 3, 4].map((n) => enlargedBy(enlarge(art(6, 5), n)))).toEqual([1, 2, 3, 4]);
  });
  it('見えない色の違いは、拡大済みの判定に影響しない', () => {
    const img = enlarge(art(6, 5), 3);
    img.data.fill(0, 0, 36 * 4);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) img.data.set([x * 9, y, 0, 0], (y * 18 + x) * 4);
    for (let y = 1; y < 3; y++) for (let x = 3; x < 18; x++) img.data[(y * 18 + x) * 4 + 3] = 0;
    for (let x = 3; x < 18; x++) img.data[x * 4 + 3] = 0;
    expect(enlargedBy(img)).toBe(3);
  });
  it('置き場所の座標', () => {
    expect(placeOnScreen(300, 600, 'portrait', { horizontal: 'left', vertical: 'bottom' })).toEqual({ x: 0, y: 24 });
    expect(placeOnScreen(300, 400, 'portrait', { horizontal: 'right', vertical: 'above' })).toEqual({ x: 516, y: 44 });
    expect(placeOnScreen(816, 624, 'still', { horizontal: 'left', vertical: 'above' })).toEqual({ x: 0, y: 0 });
  });
  it('大きさの違う絵は、下端と中央をそろえる', () => {
    const img = art(2, 2);
    const out = padTo(img, 6, 5);
    expect(out.data.slice((3 * 6 + 2) * 4, (3 * 6 + 4) * 4)).toEqual(img.data.slice(0, 8));
    expect(padTo(img, 2, 2)).toBe(img);
  });
  it('規格どおりのスチルには何も知らせない', () => {
    expect(checkStill(art(272, 208), 'still', 3, { width: 272, height: 208 })).toEqual([]);
  });
  it('スチルの透明、半透明、大きさの違いを知らせる', () => {
    const img = art(200, 208);
    img.data[3] = 0;
    img.data[7] = 128;
    expect(checkStill(img, 'still', 3)[0]).toEqual({ level: 'error', text: '半透明のドットが1個ある' });
    const found = texts(img, 'still', 3, { width: 272, height: 208 });
    for (const t of ['透明のドットが1個', '見本（272×208）と大きさが違う', '周りが空く']) expect(found).toContain(t);
  });
  it('立ち絵の背景、はみ出し、拡大済みを知らせる', () => {
    const found = texts(enlarge(art(100, 208), 3), 'portrait', 3);
    for (const t of ['背景が塗られている', 'はみ出す', 'すでに3倍']) expect(found).toContain(t);
  });
});
