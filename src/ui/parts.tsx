import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Rect, RgbaImage } from '../core/image';
import { messageOf, readPng, toCanvas } from './io';

interface PictureProps {
  image: RgbaImage;
  label: string;
  /** 表示する範囲と、描き直す大きさ。省略時は画像全体を等倍で描く */
  view?: { rect: Rect; width: number; height: number };
  zoom?: number;
}

/** 画像を表示する。zoom=1 で画像の1画素が画面の1画素になるよう、Windowsの拡大率を打ち消す。 */
export function Picture({ image, label, view, zoom = 1 }: PictureProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const source = useMemo(() => toCanvas(image), [image]);
  const width = view?.width ?? image.width;
  const height = view?.height ?? image.height;
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    const r = view?.rect ?? { x: 0, y: 0, width, height };
    ctx.drawImage(source, r.x, r.y, r.width, r.height, 0, 0, width, height);
  }, [source, view, width, height]);
  const ratio = window.devicePixelRatio || 1;
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      width={width}
      height={height}
      style={{ width: (width * zoom) / ratio, height: (height * zoom) / ratio }}
    />
  );
}

interface SlotProps {
  label: string;
  image?: RgbaImage;
  small?: boolean;
  onLoad: (image: RgbaImage) => void;
  onClear?: () => void;
  onError: (message: string) => void;
}

/** クリックかドロップでPNGを1枚受け取る枠 */
export function ImageSlot({ label, image, small, onLoad, onClear, onError }: SlotProps) {
  const [over, setOver] = useState(false);
  const latest = useRef(0);
  const url = useMemo(() => (image ? toCanvas(image).toDataURL() : undefined), [image]);
  const load = async (file?: File) => {
    if (!file) return;
    const turn = ++latest.current;
    try {
      const loaded = await readPng(file);
      if (turn === latest.current) onLoad(loaded);
    } catch (e) {
      onError(messageOf(e));
    }
  };
  return (
    <div className={`slot${small ? ' small' : ''}`}>
      <label
        className={over ? 'over' : ''}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void load(e.dataTransfer.files[0]);
        }}
      >
        <span>{label}</span>
        {url ? <img src={url} alt="" /> : <em>PNGを選ぶか、ここへドロップ</em>}
        <input
          type="file"
          accept="image/png"
          aria-label={label}
          onChange={(e) => {
            void load(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      {image && onClear && (
        <button type="button" onClick={onClear}>
          外す
        </button>
      )}
    </div>
  );
}

interface ChoiceProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}

export function Choice<T extends string | number>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="choices">
        {options.map(([v, text]) => (
          <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Check(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      {props.label}
    </label>
  );
}

interface EyeProps {
  use: boolean;
  coverage: number;
  onUse: (v: boolean) => void;
  onCoverage: (v: number) => void;
}

export function EyeControls({ use, coverage, onUse, onCoverage }: EyeProps) {
  return (
    <fieldset>
      <legend>目レイヤー（検証）</legend>
      <Check label="目を優先して残す" checked={use} onChange={onUse} />
      <label className="range">
        残す条件：1ドットの{Math.round(coverage * 100)}%以上
        <input
          type="range"
          min={0.05}
          max={0.6}
          step={0.05}
          value={coverage}
          disabled={!use}
          onChange={(e) => onCoverage(Number(e.target.value))}
        />
        <small>小さいほど目が残りやすく、大きくなります</small>
      </label>
    </fieldset>
  );
}

export function Palette({ colors }: { colors: readonly number[] }) {
  return (
    <div className="palette" aria-label={`使用色 ${colors.length}色`}>
      <span>{colors.length}色</span>
      {colors.map((c) => {
        const hex = `#${c.toString(16).padStart(6, '0')}`;
        return <i key={c} style={{ background: hex }} title={hex} />;
      })}
    </div>
  );
}

export function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="warning" role="status">
      {children}
    </p>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;
}
