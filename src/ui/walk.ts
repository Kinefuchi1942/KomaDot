import type { RgbaImage } from '../core/image';
import type { WalkKey, WalkResult, WalkSettings } from '../core/walk';

/** 1→2→3→2 の順。値はシートの列 */
const ORDER = [0, 1, 2, 1];

/** 再生する列。ないコマは飛ばす */
export function playOrder(row: readonly (RgbaImage | null)[]): number[] {
  const order = ORDER.filter((c) => row[c]);
  return order.length > 0 && order.every((c) => c === order[0]) ? [order[0]] : order;
}

export const SPEEDS = [
  [500, '遅い'],
  [250, '標準'],
  [125, '速い'],
] as const;

export type WalkSlots = Partial<Record<WalkKey, RgbaImage>>;

export interface WalkInput {
  images: WalkSlots;
  eyes: WalkSlots;
  settings: WalkSettings;
}

/** 2つの画面で共有する、見本の変換結果 */
export interface WalkSampleState {
  input: WalkInput;
  result?: WalkResult;
  error?: string;
}

/** 見本のコマに対応する、元の絵の表示範囲 */
export function sourceLayer(sample: WalkSampleState, row: number, column: number) {
  const origin = sample.result?.origins[row][column];
  const image = origin && sample.input.images[origin.key];
  return image ? { image, rect: origin.rect, flip: origin.flip, flipRange: origin.range, smooth: true } : null;
}

