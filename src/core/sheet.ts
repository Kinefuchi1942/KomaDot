import { flipWithin, stepFlipRange, type FlipRanges } from './flip';
import { blit, createImage, enlarge, flipHorizontal, opaqueBounds, type RgbaImage } from './image';

/** ツクールの並び。cells[行][列]。行は下・左・右・上、列は一歩・立ち・逆の一歩 */
export type CellGrid = (RgbaImage | null)[][];

export const ROWS = 4;
export const COLUMNS = 3;
/** 行の呼び方。ツクールの下・左・右・上に当たる */
export const ROW_LABELS = ['正面', '左向き', '右向き', '背面'] as const;

export function cellLabel(row: number, column: number): string {
  const side = row === 1 || row === 2;
  return `${ROW_LABELS[row]}・${(side ? ['一歩1', '立ち', '一歩2'] : ['一歩', '立ち', '逆の一歩'])[column]}`;
}

export const emptyGrid = (): CellGrid => Array.from({ length: ROWS }, () => Array<null>(COLUMNS).fill(null));

/** コマを規格の位置に並べる。空きは透明 */
export function composeSheet(cells: CellGrid, dotSize: number): RgbaImage {
  const sheet = createImage(dotSize * COLUMNS, dotSize * ROWS);
  cells.forEach((row, y) => row.forEach((cell, x) => cell && blit(sheet, cell, x * dotSize, y * dotSize)));
  return sheet;
}

function crop(img: RgbaImage, x: number, y: number, size: number): RgbaImage {
  const out = createImage(size, size);
  for (let row = 0; row < size; row++) {
    const from = ((y + row) * img.width + x) * 4;
    out.data.set(img.data.subarray(from, from + size * 4), row * size * 4);
  }
  return out;
}

/** シートを12コマに分ける。何も描かれていないコマは null */
export function splitSheet(sheet: RgbaImage, dotSize: number): CellGrid {
  return emptyGrid().map((row, y) =>
    row.map((_, x) => {
      const cell = crop(sheet, x * dotSize, y * dotSize, dotSize);
      return opaqueBounds(cell, 1) ? cell : null;
    }),
  );
}

/** 1コマの一辺として認めるドット数 */
const DOT_SIZES = [48, 24];

export type OwnImage = { kind: 'sheet' | 'cell'; dotSize: number };

/** 本人が描いたPNGが、シートか1コマかを寸法で見分ける。規格と違えばエラー */
export function identifyOwn({ width, height }: { width: number; height: number }): OwnImage {
  for (const dotSize of DOT_SIZES) {
    if (width === dotSize * COLUMNS && height === dotSize * ROWS) return { kind: 'sheet', dotSize };
    if (width === dotSize && height === dotSize) return { kind: 'cell', dotSize };
  }
  throw new Error(
    `大きさが規格と違います（${width}×${height}）。シートは144×192、1コマは48×48で書き出してください（粗さ2倍なら72×96、24×24）。`,
  );
}

/** 左右反転で互いに補えるコマ。立ちの正面と背面にはない */
export function mirrorOf(row: number, column: number): [row: number, column: number] | null {
  if (row === 1) return [2, column];
  if (row === 2) return [1, column];
  return column === 1 ? null : [row, 2 - column];
}

export type CellState = 'drawn' | 'mirrored' | 'empty';

export interface OwnCell {
  state: CellState;
  image: RgbaImage | null;
}

/** 描いたコマを優先し、空きを左右反転で補う。noMirror に入れたコマ（行*3+列）は補わない。正面と背面は ranges の範囲だけを反転する */
export function fillByMirror(drawn: CellGrid, noMirror: ReadonlySet<number>, ranges: FlipRanges = {}): OwnCell[][] {
  return drawn.map((row, y) => {
    const range = stepFlipRange(y, row, ranges);
    return row.map((image, x): OwnCell => {
      if (image) return { state: 'drawn', image };
      const pair = mirrorOf(y, x);
      const source = pair && drawn[pair[0]][pair[1]];
      if (!source || noMirror.has(y * COLUMNS + x)) return { state: 'empty', image: null };
      return { state: 'mirrored', image: range ? flipWithin(source, range) : flipHorizontal(source) };
    });
  });
}

/** ツクール用のシート。1コマ48×48になるよう整数倍に拡大する */
export function exportSheet(cells: CellGrid, dotSize: number): RgbaImage {
  const sheet = composeSheet(cells, dotSize);
  return dotSize === 48 ? sheet : enlarge(sheet, 48 / dotSize);
}
