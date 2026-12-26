import { useMemo, useRef, useState, type ReactNode } from 'react';
import { encodeAco, toHex } from '../core/aco';
import type { Finding } from '../core/check';
import type { RgbaImage } from '../core/image';
import { addToHistogram, type Histogram } from '../core/palette';
import { messageOf, readPng, saveBlob, toCanvas } from './io';

interface SlotProps {
  label: string;
  image?: RgbaImage;
  small?: boolean;
  /** 本人が描いたドット。色の補正をせずに読む */
  exact?: boolean;
  onLoad: (image: RgbaImage) => void;
  onClear?: () => void;
  onError: (message: string) => void;
}

/** クリックかドロップでPNGを1枚受け取る枠 */
export function ImageSlot({ label, image, small, exact, onLoad, onClear, onError }: SlotProps) {
  const [over, setOver] = useState(false);
  const latest = useRef(0);
  const url = useMemo(() => (image ? toCanvas(image).toDataURL() : undefined), [image]);
  const load = async (file?: File) => {
    if (!file) return;
    const turn = ++latest.current;
    try {
      const loaded = await readPng(file, exact);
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

interface NumberProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

/** 整数の入力欄。Enterか、欄を離れたときに確定する。全角の数字も受け付け、範囲外は端の値にする */
export function NumberInput({ label, value, min, max, onChange }: NumberProps) {
  const [text, setText] = useState<string>();
  const commit = () => {
    setText(undefined);
    const digits = text?.normalize('NFKC').trim();
    if (!digits || !/^\d+$/.test(digits)) return;
    const next = Math.min(max, Math.max(min, Number(digits)));
    if (next !== value) onChange(next);
  };
  return (
    <label>
      {label}
      <input
        inputMode="numeric"
        value={text ?? value}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) commit();
        }}
      />
    </label>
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
      <legend>目レイヤー</legend>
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

interface PaletteProps {
  /** 使用量を数える絵 */
  images: readonly RgbaImage[];
  fileName: string;
  onError: (message: string) => void;
}

/** 見本で使っている色を多い順に並べ、保存とコピーのボタンを付ける */
export function PalettePanel({ images, fileName, onError }: PaletteProps) {
  const [copied, setCopied] = useState(false);
  const colors = useMemo(() => {
    const hist: Histogram = new Map();
    for (const img of images) addToHistogram(hist, img);
    const total = [...hist.values()].reduce((sum, n) => sum + n, 0);
    return [...hist].sort((a, b) => b[1] - a[1]).map(([color, n]) => ({ color, percent: (n / total) * 100 }));
  }, [images]);
  const list = colors.map((c) => c.color);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(list.map(toHex).join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onError('色コードをコピーできませんでした。ブラウザの設定でクリップボードが禁止されていないか確かめてください。');
    }
  };
  return (
    <div>
      <h2>使っている色　{colors.length}色</h2>
      <ul className="palette">
        {colors.map(({ color, percent }) => (
          <li key={color}>
            <i style={{ background: toHex(color) }} />
            <code>{toHex(color)}</code>
            <span>{percent < 1 ? '1%未満' : `${Math.round(percent)}%`}</span>
          </li>
        ))}
      </ul>
      <div className="stack">
        <button type="button" onClick={() => saveBlob(new Blob([encodeAco(list)]), fileName)}>
          パレットを保存（.aco）
        </button>
        <button type="button" onClick={() => void copy()}>{copied ? 'コピーしました' : '色コードをコピー'}</button>
      </div>
    </div>
  );
}

/** 規格チェックの結果 */
export function Findings({ size, findings }: { size: string; findings: readonly Finding[] }) {
  return (
    <>
      <ul className="findings">
        <li className="ok">寸法：{size}</li>
        {!findings.some((f) => f.level === 'error') && <li className="ok">半透明のドット：なし</li>}
        {findings.map((f) => (
          <li key={f.text} className={f.level}>
            <b>{f.level === 'error' ? '誤り' : '確認'}</b> {f.text}
            {f.colors && (
              <span className="chips">
                {f.colors.slice(0, 12).map((c) => <i key={c} style={{ background: toHex(c) }} title={toHex(c)} />)}
                {f.colors.length > 12 && `ほか${f.colors.length - 12}色`}
              </span>
            )}
          </li>
        ))}
      </ul>
      <small>「確認」は、わざとそう描いたのなら直さなくて構いません。</small>
    </>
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
