import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Rect, RgbaImage } from '../core/image';
import {
  FULL_RANGE, layoutStill, MIN_RANGE_SIZE, moveRange, resizeRange, type LayoutSettings, type StillRange,
} from '../core/still';
import { toCanvas } from './io';

const VIEW_WIDTH = 480;
const VIEW_HEIGHT = 320;
const CORNERS = [['left', 'top'], ['right', 'top'], ['left', 'bottom'], ['right', 'bottom']] as const;
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

interface Drag {
  /** 動かす角。なければ範囲全体を動かす */
  corner?: { right: boolean; bottom: boolean };
  /** 押したときの範囲と、範囲（または角）から見たポインターのずれ */
  rect: Rect;
  x: number;
  y: number;
}

interface Props {
  image: RgbaImage;
  settings: LayoutSettings;
  onChange: (range: StillRange) => void;
}

/** 元の絵の上で、ドット化する範囲を枠で選ぶ。ドラッグ中は枠だけを動かし、離したときに確定する。 */
export function RangePicker({ image, settings, onChange }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<StillRange | null>(null);
  const range = draft ?? settings.range;
  const { rect, dotsWidth } = layoutStill(image, { ...settings, range });
  const scale = Math.min(VIEW_WIDTH / image.width, VIEW_HEIGHT / image.height);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  useEffect(() => {
    const el = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    el.width = Math.round(width * dpr);
    el.height = Math.round(height * dpr);
    const ctx = el.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(toCanvas(image), 0, 0, el.width, el.height);
  }, [image, width, height]);

  /** ポインターの位置を元の絵の座標にする */
  const pointOf = (e: PointerEvent) => {
    const box = stage.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - box.left) / box.width) * image.width,
      y: ((e.clientY - box.top) / box.height) * image.height,
    };
  };
  const start = (e: PointerEvent<HTMLElement>, corner?: Drag['corner']) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pointOf(e);
    const x = corner?.right ? rect.x + rect.width : rect.x;
    const y = corner?.bottom ? rect.y + rect.height : rect.y;
    drag.current = { corner, rect, x: p.x - x, y: p.y - y };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = pointOf(e);
    const x = p.x - d.x;
    const y = p.y - d.y;
    setDraft(d.corner
      ? resizeRange(image, d.rect, d.corner.right, d.corner.bottom, x, y)
      : moveRange(image, d.rect, x - d.rect.x, y - d.rect.y));
  };
  const finish = (commit: boolean) => {
    if (!drag.current) return;
    drag.current = null;
    if (commit && draft) onChange(draft);
    setDraft(null);
  };
  /** 矢印キーで1ドット、Shiftを足すと10ドット動かす */
  const key = (e: KeyboardEvent) => {
    const arrow = ARROWS[e.key];
    if (!arrow) return;
    e.preventDefault();
    const step = (rect.width / dotsWidth) * (e.shiftKey ? 10 : 1);
    onChange(moveRange(image, rect, arrow[0] * step, arrow[1] * step));
  };

  return (
    <div className="range-picker">
      <h2>ドット化する範囲</h2>
      <div ref={stage} className="range-stage" style={{ width, aspectRatio: `${width} / ${height}` }}>
        <canvas ref={canvas} />
        <div
          className="range-frame"
          role="group"
          tabIndex={0}
          aria-label="ドット化する範囲。矢印キーで動かせます"
          style={{
            left: `${(rect.x / image.width) * 100}%`,
            top: `${(rect.y / image.height) * 100}%`,
            width: `${(rect.width / image.width) * 100}%`,
            height: `${(rect.height / image.height) * 100}%`,
          }}
          onPointerDown={(e) => start(e)}
          onPointerMove={move}
          onPointerUp={() => finish(true)}
          onPointerCancel={() => finish(false)}
          onKeyDown={key}
        >
          {CORNERS.map(([h, v]) => (
            <i key={h + v} className={`${h} ${v}`} onPointerDown={(e) => start(e, { right: h === 'right', bottom: v === 'bottom' })} />
          ))}
        </div>
      </div>
      <div className="toolbar">
        <label>範囲の大きさ
          <input type="range" min={MIN_RANGE_SIZE * 100} max={100} value={Math.round(range.size * 100)}
            onChange={(e) => onChange({ ...settings.range, size: Number(e.target.value) / 100 })} />
          {Math.round(range.size * 100)}%
        </label>
        <button type="button" onClick={() => onChange(FULL_RANGE)}>最大・中央に戻す</button>
      </div>
      <small>
        枠の中をドラッグすると動き、四隅をドラッグすると大きさが変わります。縦横比は出力サイズと同じです。
        今の範囲：左{Math.round(rect.x)}、上{Math.round(rect.y)}から{Math.round(rect.width)}×{Math.round(rect.height)}（元の絵は{image.width}×{image.height}）
      </small>
    </div>
  );
}
