import { memo, useDeferredValue, useMemo, useState } from 'react';
import type { FlipRange } from '../core/flip';
import { encodeGif } from '../core/gif';
import { enlarge, hasFilledBackground, type RgbaImage } from '../core/image';
import { cellLabel, COLUMNS } from '../core/sheet';
import { convertWalk, WALK_KEYS, type WalkKey, type WalkSettings } from '../core/walk';
import { Compare, DotView, zoomFor, type Pane } from './DotView';
import { FlipRangePicker } from './FlipRangePicker';
import { messageOf, saveBlob, savePng } from './io';
import { Check, Choice, ErrorText, EyeControls, ImageSlot, PalettePanel, Warning } from './parts';
import { isSame, useVariantBase, variedOf, type VariantItem } from './variants';
import { playOrder, sourceLayer, SPEEDS, type WalkInput, type WalkSampleState } from './walk';
import { Walker } from './Walker';

const LABELS: Record<WalkKey, string> = {
  frontStand: '正面・立ち',
  frontStep: '正面・一歩',
  backStand: '背面・立ち',
  backStep: '背面・一歩',
  sideStand: '左向き・立ち',
  sideStep1: '左向き・一歩1',
  sideStep2: '左向き・一歩2',
};

type Direction = 'front' | 'side' | 'back';
/** 見本を表示する、シートの行。横は左向き */
const ROW_OF: Record<Direction, number> = { front: 0, side: 1, back: 3 };
const HINTS: Record<Direction, string> = {
  front: '2枚で歩きます。逆の一歩は、首から下だけを左右反転して補います。',
  side: '3枚で歩きます。右向きは左右反転で補います。',
  back: '2枚で歩きます。逆の一歩は、首から下だけを左右反転して補います。',
};

const VIEW_SIZE = 336;
const COLORS = [8, 12, 16, 24, 32];
/** GIFは描画ソフトの横に置いて見るため、拡大しておく */
const GIF_SIZE = 384;

const colorsOf = (s: WalkSettings) => `${s.colors}色`;
const methodOf = (s: WalkSettings) => (s.method === 'average' ? '平均色' : '最も多い色');
const coarsenessOf = (s: WalkSettings) => (s.coarseness === 1 ? '48×48' : '24×24');

/** 元の設定と、そこから1つずつ変えた見本 */
function variantsOf(s: WalkSettings): VariantItem<WalkSettings>[] {
  const coarse: WalkSettings = { ...s, coarseness: s.coarseness === 1 ? 2 : 1 };
  const colors: WalkSettings = { ...s, colors: s.colors > 8 ? 8 : 16 };
  const method: WalkSettings = { ...s, method: s.method === 'dominant' ? 'average' : 'dominant' };
  return [
    { name: '元の設定', text: `${coarsenessOf(s)}・${colorsOf(s)}・${methodOf(s)}`, settings: s },
    { name: '色数だけ変更', text: colorsOf(colors), settings: colors },
    { name: '縮小方法だけ変更', text: methodOf(method), settings: method },
    { name: '粗さだけ変更', text: coarsenessOf(coarse), settings: coarse },
  ];
}

interface VariantProps {
  input: WalkInput;
  settings: WalkSettings;
  row: number;
  column: number;
}

/** 1つずつ部品に分け、変換の合間に画面の操作を受け付けられるようにする */
const Variant = memo(function Variant({ input, settings, row, column }: VariantProps) {
  const { cells, dotSize } = useMemo(() => convertWalk(input.images, settings, input.eyes), [input, settings]);
  const cell = cells[row][column] ?? cells[row].find((c) => c !== null);
  return cell ? <Thumb image={cell} dotSize={dotSize} label="" /> : null;
});

interface Props {
  sample: WalkSampleState;
  /** 操作中の設定。sample は変換が追いつくまで1つ前の値になる */
  current: WalkInput;
  useEyes: boolean;
  onUseEyes: (use: boolean) => void;
  onImage: (key: WalkKey, image: RgbaImage) => void;
  onEyes: (key: WalkKey, image?: RgbaImage) => void;
  onSettings: (patch: Partial<WalkSettings>) => void;
  onFlipRange: (side: 'front' | 'back', range?: FlipRange) => void;
  onTestImages: () => void;
}

export function WalkSamplePage({ sample, current, useEyes, onUseEyes, onImage, onEyes, onSettings, onFlipRange, onTestImages }: Props) {
  const [direction, setDirection] = useState<Direction>('front');
  const [column, setColumn] = useState(1);
  const [view, setView] = useState<'motion' | 'source' | 'overlay'>('motion');
  const [opacity, setOpacity] = useState(50);
  const [grid, setGrid] = useState(true);
  const [onion, setOnion] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [interval, setInterval] = useState(250);
  const [message, setMessage] = useState('');

  const { result, error } = sample;
  const { settings, images, eyes } = current;
  const keys = WALK_KEYS.filter((key) => key.startsWith(direction));
  const row = ROW_OF[direction];
  const cells = result?.cells[row];
  const image = cells?.[column] ?? null;
  const filled = useMemo(() => WALK_KEYS.filter((key) => images[key] && hasFilledBackground(images[key])), [images]);
  const all = useMemo(() => (result ? result.cells.flat().filter((c) => c !== null) : []), [result]);
  const attempt = (work: () => void | Promise<void>) => {
    setMessage('');
    Promise.resolve().then(work).catch((e) => setMessage(messageOf(e)));
  };

  const panes = useMemo((): Pane[] => {
    if (!image || !cells) return [];
    const source = sourceLayer(sample, row, column);
    const previous = onion ? cells[column === 1 ? 0 : 1] : null;
    const title = `見本（${cellLabel(row, column)}）`;
    const layers = [{ image }, ...(previous ? [{ image: previous, opacity: 0.4 }] : [])];
    if (view === 'overlay' && source) {
      return [{ title: '元の絵に見本を重ねたもの', layers: [source, { image, opacity: opacity / 100 }], probe: image }];
    }
    if (view === 'source' && source) return [{ title: '元の絵', layers: [source] }, { title, layers, probe: image }];
    return [{ title, layers, probe: image }];
  }, [sample, cells, image, row, column, view, onion, opacity]);

  // 設定違いの見本は、主の見本を出した後に計算する
  const later = useDeferredValue(sample, null);
  const base = useVariantBase(settings, variantsOf);
  const variants = useMemo(
    () => (later?.result ? variantsOf({ ...later.input.settings, ...variedOf(base) }) : []),
    [later, base],
  );

  const step = (move: number) => {
    setPlaying(false);
    if (!cells) return;
    for (let i = 1; i <= COLUMNS; i++) {
      const next = (column + move * i + COLUMNS * i) % COLUMNS;
      if (cells[next]) return setColumn(next);
    }
  };
  const saveGif = () => {
    if (!result || !cells) return;
    const frames = playOrder(cells).map((c) => enlarge(cells[c]!, GIF_SIZE / result.dotSize));
    const gif = encodeGif(frames, result.palette, interval);
    saveBlob(new Blob([gif], { type: 'image/gif' }), `見本_動き_${{ front: '正面', side: '左向き', back: '背面' }[direction]}.gif`);
  };

  return (
    <main>
      <aside>
        <Choice label="向き" value={direction} onChange={setDirection}
          options={[['front', '正面'], ['side', '横'], ['back', '背面']]} />
        <fieldset data-tour="walk-source">
          <legend>元の絵（ラフで可）</legend>
          <div className="slots">
            {keys.map((key) => (
              <ImageSlot key={key} label={LABELS[key]} image={images[key]}
                onLoad={(img) => { onImage(key, img); setMessage(''); }} onError={setMessage} />
            ))}
          </div>
          <small>{HINTS[direction]}背景は透明、キャンバスは全部同じ大きさで、体を左右の中央に描いてください。</small>
        </fieldset>
        <Choice label="粗さ" value={settings.coarseness} onChange={(coarseness) => onSettings({ coarseness })}
          options={[[1, '48×48'], [2, '24×24']]} />
        <Choice label="色数（全コマ共通）" value={settings.colors} onChange={(colors) => onSettings({ colors })}
          options={COLORS.map((n) => [n, String(n)] as const)} />
        <details>
          <summary>詳しい設定</summary>
          <Choice label="縮小方法" value={settings.method} onChange={(method) => onSettings({ method })}
            options={[['dominant', '最も多い色'], ['average', '平均色']]} />
          <Choice label="左右の中心" value={settings.center} onChange={(center) => onSettings({ center })}
            options={[['canvas', 'キャンバスの中央'], ['pose', '立ちポーズの中央']]} />
          <small>歩くと左右に揺れるときは切り替えてください。</small>
          <EyeControls use={useEyes} coverage={settings.eyeCoverage} onUse={onUseEyes}
            onCoverage={(eyeCoverage) => onSettings({ eyeCoverage })} />
          {direction !== 'back' && (
            <div className="slots">
              {keys.map((key) => (
                <ImageSlot key={key} small label={`目（${LABELS[key]}）`} image={eyes[key]}
                  onLoad={(img) => { onEyes(key, img); setMessage(''); }} onClear={() => onEyes(key)} onError={setMessage} />
              ))}
            </div>
          )}
        </details>
        <button type="button" data-tour="walk-source" onClick={() => { onTestImages(); setMessage(''); }}>テスト用の絵を読み込む</button>
      </aside>

      <section data-tour="walk-view">
        <ErrorText>{message || error}</ErrorText>
        {filled.length > 0 && (
          <Warning>
            背景が塗りつぶされているようです（{filled.map((k) => LABELS[k]).join('、')}）。このままだと背景も見本に入ります。背景を透明にしたPNGで書き出し直してください。
          </Warning>
        )}
        <div className="toolbar">
          <Choice label="見かた" value={view} onChange={setView}
            options={[['motion', 'コマと動き'], ['source', '元の絵と比べる'], ['overlay', '元の絵に重ねる']]} />
          <Check label="格子線" checked={grid} onChange={setGrid} />
          <Check label="前のコマを透かす" checked={onion} onChange={setOnion} />
          {view === 'overlay' && (
            <label>見本の濃さ
              <input type="range" min={0} max={100} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
            </label>
          )}
        </div>
        {!cells?.some(Boolean) && (
          <p className="empty">左の枠に、この向きの絵を入れてください。1枚なら止まった見本、一歩の絵もあれば歩く見本になります。</p>
        )}
        {result && cells?.some(Boolean) && (
          <>
            <div className="views">
              {image ? (
                <div>
                  <Compare panes={panes} width={result.dotSize} height={result.dotSize}
                    zoom={zoomFor(VIEW_SIZE, result.dotSize)} grid={grid} />
                </div>
              ) : (
                <p className="empty">「{cellLabel(row, column)}」はまだありません。</p>
              )}
              {view === 'motion' && (
                <figure>
                  <figcaption>動き</figcaption>
                  <div className="checker">
                    <Walker label="動き" row={cells} dotSize={result.dotSize} zoom={zoomFor(VIEW_SIZE, result.dotSize)}
                      playing={playing} interval={interval} />
                  </div>
                </figure>
              )}
            </div>
            <div className="toolbar">
              <div className="choices">
                <button type="button" onClick={() => step(-1)}>◀ 前のコマ</button>
                <button type="button" onClick={() => setPlaying((p) => !p)}>{playing ? '止める' : '歩かせる'}</button>
                <button type="button" onClick={() => step(1)}>次のコマ ▶</button>
              </div>
              <Choice label="速さ" value={interval} onChange={setInterval} options={SPEEDS} />
            </div>
            <h2>コマ</h2>
            <div className="frames">
              {cells.map((cell, c) => (
                <button type="button" key={c} aria-pressed={c === column} disabled={!cell} onClick={() => setColumn(c)}>
                  {cell ? <Thumb image={cell} dotSize={result.dotSize} label="" /> : <em>まだ</em>}
                  {cellLabel(row, c)}
                </button>
              ))}
            </div>
            {direction !== 'side' && cells[0] && (
              <FlipRangePicker source={cells[0]} cells={cells} row={row} ranges={settings.flipRanges}
                onChange={(range) => onFlipRange(direction, range)} />
            )}
            <h2>設定を変えた見本</h2>
            <div className="frames">
              {later && variants.map(({ name, text, settings: s }) => (
                <button type="button" key={name} aria-pressed={isSame(s, settings)} onClick={() => onSettings(variedOf(s))}>
                  <Variant input={later.input} settings={s} row={row} column={column} />
                  <strong>{name}</strong>
                  <span>{text}</span>
                </button>
              ))}
            </div>
            <small>押すと、その設定に切り替わります。青い枠が今の設定です。設定欄でここにない設定を選ぶと、それを元に見本を作り直します。</small>
          </>
        )}
      </section>

      <aside data-tour="walk-save">
        {result && all.length > 0 ? (
          <>
            <div>
              <h2>持ち帰る</h2>
              <div className="stack">
                <button type="button" className="primary"
                  onClick={() => attempt(() => savePng(result.sheet, `見本シート_${result.sheet.width}x${result.sheet.height}.png`))}>
                  シートの下敷きを保存
                </button>
                <button type="button" disabled={!image}
                  onClick={() => attempt(() => savePng(image!, `見本_${cellLabel(row, column).replace('・', '_')}.png`))}>
                  このコマの下敷きを保存
                </button>
                <button type="button" disabled={!cells?.some(Boolean)} onClick={() => attempt(saveGif)}>動きをGIFで保存</button>
              </div>
              <small>
                下敷きは1ドット＝1画素です。CLIP STUDIO PAINTで{result.sheet.width}×{result.sheet.height}のキャンバスを作り、別レイヤーに置いて使います。
                絵を足すと、ほかのコマの縮尺や色も変わることがあります。
              </small>
            </div>
            <PalettePanel images={all} fileName="見本パレット.aco" onError={setMessage} />
          </>
        ) : (
          <small>見本ができると、ここから下敷きとパレットを保存できます。</small>
        )}
      </aside>
    </main>
  );
}

export function Thumb({ image, dotSize, label, size = 96 }: { image: RgbaImage; dotSize: number; label: string; size?: number }) {
  const layers = useMemo(() => [{ image }], [image]);
  return <DotView label={label} width={dotSize} height={dotSize} zoom={zoomFor(size, dotSize)} layers={layers} />;
}
