import { memo, useEffect, useRef, useState, type PointerEvent } from 'react';
import { flipBox, type FlipRange } from '../core/flip';
import type { Rect, RgbaImage } from '../core/image';
import { toHex } from '../core/aco';
import { toCanvas } from './io';

export interface Layer {
  image: RgbaImage;
  /** 画像のうち表示する範囲。省略時は全体 */
  rect?: Rect;
  flip?: boolean;
  /** 反転する範囲。なければ全体 */
  flipRange?: FlipRange | null;
  opacity?: number;
  /** ドット絵ではない元の絵。なめらかに縮小する */
  smooth?: boolean;
}

interface DotViewProps {
  label: string;
  /** 縦横のドット数 */
  width: number;
  height: number;
  /** 1ドットを画面の何画素で表示するか */
  zoom: number;
  layers: readonly Layer[];
  grid?: boolean;
}

const dpr = () => window.devicePixelRatio || 1;

/** 1ドットが整数の画素になる範囲で、size（CSSの長さ）に最も近い倍率 */
export const zoomFor = (size: number, dots: number) => Math.max(1, Math.round((size * dpr()) / dots));

/** 絵を重ねて表示する。Windowsの拡大率を打ち消し、ドットの大きさをそろえる。 */
export const DotView = memo(function DotView({ label, width, height, zoom, layers, grid }: DotViewProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = width * zoom;
  const h = height * zoom;
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    for (const { image, rect, flip, flipRange, opacity = 1, smooth = false } of layers) {
      const r = rect ?? { x: 0, y: 0, width: image.width, height: image.height };
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.imageSmoothingEnabled = smooth;
      ctx.imageSmoothingQuality = 'high';
      const draw = () => ctx.drawImage(toCanvas(image), r.x, r.y, r.width, r.height, 0, 0, w, h);
      if (flip && flipRange) {
        // 範囲の外はそのまま、中は反転して描く
        const { left, top, right, bottom } = flipBox(flipRange, width);
        const inside = new Path2D();
        inside.rect(left * zoom, top * zoom, (right - left) * zoom, (bottom - top) * zoom);
        const outside = new Path2D(inside);
        outside.rect(0, 0, w, h);
        ctx.save();
        ctx.clip(outside, 'evenodd');
        draw();
        ctx.restore();
        ctx.clip(inside);
      }
      if (flip) ctx.setTransform(-1, 0, 0, 1, w, 0);
      draw();
      ctx.restore();
    }
    if (!grid || zoom < 4) return;
    ctx.fillStyle = 'rgba(0, 0, 0, .16)';
    for (let x = 1; x < width; x++) ctx.fillRect(x * zoom, 0, 1, h);
    for (let y = 1; y < height; y++) ctx.fillRect(0, y * zoom, w, 1);
  }, [layers, width, height, w, h, zoom, grid]);
  return (
    <canvas ref={ref} role="img" aria-label={label} width={w} height={h} style={{ width: w / dpr(), height: h / dpr() }} />
  );
});

export interface Pane {
  title: string;
  layers: readonly Layer[];
  /** 指したドットの色を文字で示す絵 */
  probe?: RgbaImage;
}

interface CompareProps {
  panes: readonly Pane[];
  width: number;
  height: number;
  zoom: number;
  grid: boolean;
}

function colorAt(img: RgbaImage, x: number, y: number): string {
  const [r, g, b, a] = img.data.subarray((y * img.width + x) * 4);
  return a === 0 ? '透明' : toHex((r << 16) | (g << 8) | b);
}

/** 同じ大きさで並べ、1つの絵でドットを指すと、すべての絵の同じ場所に枠を出す。 */
export function Compare({ panes, width, height, zoom, grid }: CompareProps) {
  const [dot, setDot] = useState<{ x: number; y: number } | null>(null);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = Math.floor(((e.clientX - box.left) / box.width) * width);
    const y = Math.floor(((e.clientY - box.top) / box.height) * height);
    const inside = x >= 0 && y >= 0 && x < width && y < height;
    setDot((old) => (!inside ? null : old?.x === x && old.y === y ? old : { x, y }));
  };
  const at = dot && dot.x < width && dot.y < height ? dot : null;
  return (
    <>
      <div className="compare">
        {panes.map(({ title, layers }) => (
          <figure key={title}>
            <figcaption>{title}</figcaption>
            <div className="checker">
              <div className="probe" onPointerMove={move} onPointerLeave={() => setDot(null)}>
                <DotView label={title} width={width} height={height} zoom={zoom} layers={layers} grid={grid} />
                {at && (
                  <i
                    className="mark"
                    style={{
                      left: `${(at.x / width) * 100}%`,
                      top: `${(at.y / height) * 100}%`,
                      width: `${100 / width}%`,
                      height: `${100 / height}%`,
                    }}
                  />
                )}
              </div>
            </div>
          </figure>
        ))}
      </div>
      <p className="readout">
        {at
          ? `左から${at.x + 1}、上から${at.y + 1}　${panes
              .filter((p) => p.probe)
              .map((p) => `${p.title}：${colorAt(p.probe!, at.x, at.y)}`)
              .join('　')}`
          : 'ドットを指すと、ほかの絵の同じ場所に枠が出て、色が分かります。'}
      </p>
    </>
  );
}
