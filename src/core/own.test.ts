import { describe, expect, it } from 'vitest';
import { encodeAco } from './aco';
import { checkCells } from './check';
import { belowNeck, flipBox, flipWithin, FULL_FLIP } from './flip';
import { encodeGif } from './gif';
import { createImage, flipHorizontal, type RgbaImage } from './image';
import { composeSheet, emptyGrid, exportSheet, fillByMirror, identifyOwn, splitSheet, type CellGrid } from './sheet';

function box(size: number, x: number, y: number, w: number, h: number, rgb: number, a = 255): RgbaImage {
  const img = createImage(size, size);
  for (let py = y; py < y + h; py++)
    for (let px = x; px < x + w; px++) img.data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, a], (py * size + px) * 4);
  return img;
}
const none = new Set<number>();
const gridOf = (put: Record<number, RgbaImage>): CellGrid =>
  emptyGrid().map((row, y) => row.map((_, x) => put[y * 3 + x] ?? null));

describe('自分のドットのシート', () => {
  const art = [0, 1, 2, 3].map((i) => box(48, 5 + i, 4, 20, 44, 0x102030 * (i + 1)));
  it('分けて並べ直しても、全画素が変わらない', () => {
    const sheet = composeSheet(gridOf({ 0: art[0], 1: art[1], 4: art[2], 11: art[3] }), 48);
    const cells = splitSheet(sheet, 48);
    expect(cells.flat().map((c) => c !== null)).toEqual([true, true, false, false, true, false, false, false, false, false, false, true]);
    expect(composeSheet(cells, 48)).toEqual(sheet);
    expect(exportSheet(cells, 48)).toEqual(sheet);
  });
  it('半透明しかないコマも、描いたものとして残す', () => {
    const faint = box(48, 3, 3, 2, 2, 0xff0000, 40);
    expect(splitSheet(composeSheet(gridOf({ 7: faint }), 48), 48)[2][1]).toEqual(faint);
  });
  it('24×24は、保存時に2倍へ拡大する', () => {
    const cell = box(24, 3, 0, 5, 24, 0xabcdef);
    const sheet = exportSheet(gridOf({ 0: cell }), 24);
    expect([sheet.width, sheet.height]).toEqual([144, 192]);
    for (let y = 0; y < 48; y++)
      for (let x = 0; x < 48; x++) {
        const from = ((y >> 1) * 24 + (x >> 1)) * 4;
        expect(sheet.data.slice((y * 144 + x) * 4, (y * 144 + x) * 4 + 4)).toEqual(cell.data.slice(from, from + 4));
      }
  });
  it('寸法でシートと1コマを見分け、規格外はエラー', () => {
    expect(identifyOwn({ width: 144, height: 192 })).toEqual({ kind: 'sheet', dotSize: 48 });
    expect(identifyOwn({ width: 72, height: 96 })).toEqual({ kind: 'sheet', dotSize: 24 });
    expect(identifyOwn({ width: 48, height: 48 })).toEqual({ kind: 'cell', dotSize: 48 });
    expect(identifyOwn({ width: 24, height: 24 })).toEqual({ kind: 'cell', dotSize: 24 });
    expect(() => identifyOwn({ width: 960, height: 960 })).toThrow('960×960');
  });
  it('7コマから12コマがそろい、描いたコマは反転より優先する', () => {
    const seven = gridOf({ 0: art[0], 1: art[1], 3: art[2], 4: art[3], 5: art[0], 9: art[1], 10: art[2] });
    const states = fillByMirror(seven, none).flat().map((c) => c.state);
    expect(states).toEqual(['drawn', 'drawn', 'mirrored', 'drawn', 'drawn', 'drawn', 'mirrored', 'mirrored', 'mirrored', 'drawn', 'drawn', 'mirrored']);
    const filled = fillByMirror(seven, none, { front: FULL_FLIP });
    expect(filled[0][2].image).toEqual(flipHorizontal(art[0]));
    expect(filled[2][2].image).toEqual(flipHorizontal(art[0]));
    seven[0][2] = art[3];
    expect(fillByMirror(seven, none)[0][2]).toEqual({ state: 'drawn', image: art[3] });
  });
  it('補わないコマを選べる。正面の立ちは補わない', () => {
    expect(fillByMirror(gridOf({ 0: art[0] }), new Set([2]))[0].map((c) => c.state)).toEqual(['drawn', 'empty', 'empty']);
  });
});

describe('逆の一歩で反転する範囲', () => {
  /** 頭（幅20）、首（幅8）、体（幅16）。左の髪飾りと左手だけが左右非対称 */
  const person = (size = 48) => {
    const k = size / 48;
    const img = createImage(size, size);
    for (const [x, y, w, h, rgb] of [[14, 4, 20, 20, 1], [20, 24, 8, 2, 2], [16, 26, 16, 22, 3], [14, 6, 4, 4, 4], [12, 30, 4, 4, 5]]) {
      const part = box(size, x * k, y * k, w * k, h * k, rgb);
      for (let i = 0; i < part.data.length; i += 4) if (part.data[i + 3]) img.data.set(part.data.subarray(i, i + 4), i);
    }
    return img;
  };
  const rows = (img: RgbaImage, from: number, to: number) => img.data.slice(from * img.width * 4, to * img.width * 4);

  it('標準では首から下だけを反転し、頭は元のコマのまま残す', () => {
    const step = person();
    expect(flipBox(belowNeck(step), 48)).toEqual({ left: 0, top: 24, right: 48, bottom: 48 });
    for (const row of [0, 3]) {
      const made = fillByMirror(gridOf({ [row * 3]: step }), none)[row][2].image!;
      expect(rows(made, 0, 24)).toEqual(rows(step, 0, 24));
      expect(rows(made, 24, 48)).toEqual(rows(flipHorizontal(step), 24, 48));
      expect(made).not.toEqual(step);
    }
  });
  it('首の位置は、一歩より立ちのコマを優先して決める', () => {
    const step = box(48, 10, 0, 20, 48, 1);
    expect(fillByMirror(gridOf({ 0: step, 1: person() }), none)[0][2].image).toEqual(flipWithin(step, { ...FULL_FLIP, top: 0.5 }));
  });
  it('くびれがなければ中ほどから下、何もなければ全体', () => {
    expect(belowNeck(box(48, 10, 8, 20, 40, 1)).top).toBe(28 / 48);
    expect(belowNeck(createImage(48, 48))).toEqual(FULL_FLIP);
  });
  it('指定した範囲の外は1画素も変わらず、2回反転すると元に戻る', () => {
    const step = person();
    const range = { top: 28 / 48, bottom: 32 / 48, width: 26 / 48 };
    const made = flipWithin(step, range);
    for (let y = 0; y < 48; y++)
      for (let x = 0; x < 48; x++) {
        const from = y >= 28 && y < 32 && x >= 11 && x < 37 ? 47 - x : x;
        expect(made.data.slice((y * 48 + x) * 4, (y * 48 + x) * 4 + 4)).toEqual(step.data.slice((y * 48 + from) * 4, (y * 48 + from) * 4 + 4));
      }
    expect(flipWithin(made, range)).toEqual(step);
    expect(flipWithin(step, FULL_FLIP)).toEqual(flipHorizontal(step));
  });
  it('正面と背面は別々に指定でき、横向きは全体を反転する', () => {
    const step = person();
    const cells = fillByMirror(gridOf({ 0: step, 3: step, 9: step }), none, { front: FULL_FLIP });
    expect(cells[0][2].image).toEqual(flipHorizontal(step));
    expect(cells[2][0].image).toEqual(flipHorizontal(step));
    expect(cells[3][2].image).toEqual(flipWithin(step, belowNeck(step)));
  });
  it('粗さが変わっても同じ高さを指し、範囲は必ず1ドット以上残る', () => {
    expect(flipBox(belowNeck(person(24)), 24).top).toBe(12);
    expect(flipBox({ top: 1, bottom: 0, width: 0 }, 24)).toEqual({ left: 11, top: 23, right: 13, bottom: 24 });
  });
});

describe('規格チェック', () => {
  const check = (put: Record<number, RgbaImage>) => checkCells(fillByMirror(gridOf(put), none)).map((f) => `${f.level}:${f.text}`);
  const body = box(48, 10, 8, 20, 40, 0x336699);
  it('問題がなければ、残りのコマ数だけを知らせる', () => {
    expect(check({})).toEqual([]);
    expect(check({ 0: body, 1: body })).toEqual(['confirm:まだ描いていないコマが9個ある（保存すると透明になる）']);
  });
  it('半透明は誤り、足元・1コマだけの色・塗られた背景は確認', () => {
    expect(check({ 0: body, 1: body, 4: box(48, 0, 0, 1, 1, 0x336699, 128) })[0]).toBe('error:「左向き・立ち」に半透明のドットが1個ある');
    const raised = box(48, 10, 7, 20, 40, 0x336699);
    expect(check({ 0: raised, 1: body, 4: body })).toContain('confirm:「正面・一歩」の足元が、ほかのコマより1ドット高い');
    const odd = box(48, 10, 8, 20, 40, 0x336698);
    const found = checkCells(fillByMirror(gridOf({ 0: body, 1: body, 4: odd }), none));
    expect(found.find((f) => f.colors)).toMatchObject({ text: '「左向き・立ち」にしかない色が1色ある', colors: [0x336698] });
    expect(check({ 1: box(48, 0, 0, 48, 48, 0xffffff) })[0]).toContain('背景が塗られている');
  });
});

describe('書き出し', () => {
  it('.aco は第1版と第2版を持ち、色が正確', () => {
    const bytes = encodeAco([0x12ab7f, 0xffffff]);
    const view = new DataView(bytes.buffer);
    expect([view.getUint16(0), view.getUint16(2), view.getUint16(4)]).toEqual([1, 2, 0]);
    expect([view.getUint16(6), view.getUint16(8), view.getUint16(10)]).toEqual([0x1212, 0xabab, 0x7f7f]);
    expect([view.getUint16(24), view.getUint16(26), view.getUint16(28), view.getUint16(30)]).toEqual([2, 2, 0, 0x1212]);
    expect(view.getUint32(38)).toBe(8);
    expect(bytes.length).toBe(4 + 20 + 4 + 2 * (10 + 4 + 16));
  });

  /** 規格どおりに GIF を読み、コマごとの色番号を返す */
  function decodeGif(b: Uint8Array): { frames: number[][]; delays: number[] } {
    let i = 13 + 3 * (2 << (b[10] & 7));
    const frames: number[][] = [];
    const delays: number[] = [];
    while (b[i] !== 0x3b) {
      if (b[i] === 0x21) {
        if (b[i + 1] === 0xf9) delays.push(b[i + 4] | (b[i + 5] << 8));
        i += 2;
        while (b[i]) i += b[i] + 1;
        i++;
        continue;
      }
      i += 10;
      const min = b[i++];
      const data: number[] = [];
      while (b[i]) {
        data.push(...b.subarray(i + 1, i + 1 + b[i]));
        i += b[i] + 1;
      }
      i++;
      let bits = min + 1;
      let pos = 0;
      let table: number[][] = [];
      let old: number[] | null = null;
      const out: number[] = [];
      const reset = () => {
        table = Array.from({ length: (1 << min) + 2 }, (_, c) => [c]);
        bits = min + 1;
        old = null;
      };
      for (;;) {
        let code = 0;
        for (let k = 0; k < bits; k++, pos++) code |= ((data[pos >> 3] >> (pos & 7)) & 1) << k;
        if (code === 1 << min) { reset(); continue; }
        if (code === (1 << min) + 1) break;
        const entry: number[] = table[code] ?? [...old!, old![0]];
        out.push(...entry);
        if (old && table.length < 4096) table.push([...(old as number[]), entry[0]]);
        if (table.length === 1 << bits && bits < 12) bits++;
        old = entry;
      }
      frames.push(out);
    }
    return { frames, delays };
  }
  it.each([1, 2, 5, 16, 32])('GIFを読み戻すと、色も透明も一致する（%i色）', (count) => {
    const palette = Array.from({ length: count }, (_, i) => i * 0x070503);
    let seed = 7;
    const frames = [0, 1].map(() => {
      const img = createImage(150, 130);
      for (let p = 0; p < 150 * 130; p++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const c = palette[(seed >> 12) % (count + 1)];
        if (c !== undefined) img.data.set([c >> 16, (c >> 8) & 255, c & 255, 255], p * 4);
      }
      return img;
    });
    const got = decodeGif(encodeGif(frames, palette, 250));
    expect(got.delays).toEqual([25, 25]);
    frames.forEach((img, f) => {
      const want = Array.from({ length: 150 * 130 }, (_, p) =>
        img.data[p * 4 + 3] === 0 ? count : palette.indexOf((img.data[p * 4] << 16) | (img.data[p * 4 + 1] << 8) | img.data[p * 4 + 2]));
      expect(got.frames[f]).toEqual(want);
    });
  });
});
