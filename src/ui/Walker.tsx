import { useEffect, useMemo, useState } from 'react';
import type { RgbaImage } from '../core/image';
import { DotView } from './DotView';
import { playOrder } from './walk';

interface Props {
  label: string;
  row: readonly (RgbaImage | null)[];
  dotSize: number;
  zoom: number;
  playing: boolean;
  /** 1コマの長さ。MZの標準速度では15フレーム（約0.25秒） */
  interval: number;
}

/** 1方向の歩きを再生する */
export function Walker({ label, row, dotSize, zoom, playing, interval }: Props) {
  const [tick, setTick] = useState(0);
  const order = useMemo(() => playOrder(row), [row]);
  const frames = useMemo(() => row.map((image) => (image ? [{ image }] : [])), [row]);
  useEffect(() => {
    if (!playing || order.length < 2) return;
    const timer = setInterval(() => setTick((t) => t + 1), interval);
    return () => clearInterval(timer);
  }, [playing, order, interval]);
  if (order.length === 0) return null;
  return <DotView label={label} width={dotSize} height={dotSize} zoom={zoom} layers={frames[order[tick % order.length]]} />;
}
