import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { flipBox, flipWithin, FULL_FLIP, stepFlipRange, type FlipBox, type FlipRange, type FlipRanges } from '../core/flip';
import type { RgbaImage } from '../core/image';
import { DotView, zoomFor } from './DotView';
import { Choice, NumberInput } from './parts';

const VIEW_SIZE = 240;
const EDGES = ['top', 'bottom', 'left', 'right'] as const;
type Edge = (typeof EDGES)[number];

interface Props {
  /** 反転する前の一歩のコマ */
  source: RgbaImage;
  /** 同じ向きのコマ。首の位置を求めるために使う */
  cells: readonly (RgbaImage | null)[];
  row: number;
  ranges?: FlipRanges;
  /** undefined なら「首から下」に戻す */
  onChange: (range?: FlipRange) => void;
}

const toRange = ({ top, bottom, right }: FlipBox, size: number): FlipRange =>
  ({ top: top / size, bottom: bottom / size, width: (right * 2 - size) / size });

/** 逆の一歩で左右反転する範囲を、枠か数値で選ぶ。ドラッグ中はここの絵だけを変え、離したときに確定する。 */
export function FlipRangePicker({ source, cells, row, ranges, onChange }: Props) {
  const size = source.width;
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Edge | null>(null);
  const [draft, setDraft] = useState<FlipRange | null>(null);
  const range = draft ?? stepFlipRange(row, cells, ranges) ?? FULL_FLIP;
  const box = flipBox(range, size);
  const layers = useMemo(() => [{ image: flipWithin(source, range) }], [source, range]);
  const chosen = row === 0 ? ranges?.front : ranges?.back;
  const isFull = box.top === 0 && box.bottom === size && box.right === size;

  const start = (e: PointerEvent<HTMLElement>, edge: Edge) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = edge;
  };
  const move = (e: PointerEvent) => {
    const edge = drag.current;
    if (!edge) return;
    const area = stage.current!.getBoundingClientRect();
    const x = Math.round(((e.clientX - area.left) / area.width) * size);
    const y = Math.round(((e.clientY - area.top) / area.height) * size);
    const next = { ...box };
    if (edge === 'top') next.top = Math.min(size - 1, box.bottom - 1, Math.max(0, y));
    else if (edge === 'bottom') next.bottom = Math.max(box.top + 1, Math.min(size, y));
    // 左右は中央で折り返すので、片側を動かすと反対側も動く
    else next.right = Math.min(size, Math.max(size / 2 + 1, edge === 'right' ? x : size - x));
    setDraft(toRange(next, size));
  };
  const finish = (commit: boolean) => {
    if (!drag.current) return;
    drag.current = null;
    if (commit && draft) onChange(draft);
    setDraft(null);
  };

  return (
    <>
      <h2>逆の一歩で左右反転する範囲</h2>
      <div className="flip-picker">
        <div className="checker">
          <div ref={stage} className="flip-stage">
            <DotView label="反転する範囲と、できあがる逆の一歩" width={size} height={size} zoom={zoomFor(VIEW_SIZE, size)} layers={layers} />
            <div className="flip-frame" style={{
              left: `${(box.left / size) * 100}%`,
              top: `${(box.top / size) * 100}%`,
              width: `${((box.right - box.left) / size) * 100}%`,
              height: `${((box.bottom - box.top) / size) * 100}%`,
            }}>
              {EDGES.map((edge) => (
                <i key={edge} className={edge} onPointerDown={(e) => start(e, edge)} onPointerMove={move}
                  onPointerUp={() => finish(true)} onPointerCancel={() => finish(false)} />
              ))}
            </div>
          </div>
        </div>
        <div>
          <Choice label="範囲" value={!chosen ? 'neck' : isFull ? 'full' : 'custom'}
            options={[['neck', '首から下'], ['full', '全体']]}
            onChange={(v) => onChange(v === 'full' ? FULL_FLIP : undefined)} />
          <div className="toolbar" style={{ marginTop: 12 }}>
            <NumberInput label="上端" value={box.top + 1} min={1} max={box.bottom}
              onChange={(v) => onChange(toRange({ ...box, top: v - 1 }, size))} />
            <NumberInput label="下端" value={box.bottom} min={box.top + 1} max={size}
              onChange={(v) => onChange(toRange({ ...box, bottom: v }, size))} />
            <NumberInput label="幅" value={box.right - box.left} min={2} max={size}
              onChange={(v) => onChange(toRange({ ...box, right: size / 2 + Math.round(v / 2) }, size))} />
          </div>
          <small>
            枠の中だけを反転し、外は一歩のコマのまま残します。枠の辺をドラッグするか、ドット数を入れて変えられます。
            左右は中央で折り返すため、両側が一緒に動きます。三つ編みや髪飾りが反対側へ移るときは、上端を下げて足だけにしてください。
            「見本を見る」と「自分のドットを確かめる」で同じ範囲を使います。
          </small>
        </div>
      </div>
    </>
  );
}
