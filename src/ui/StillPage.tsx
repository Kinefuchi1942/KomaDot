import { memo, useDeferredValue, useMemo, useState } from 'react';
import { hasFilledBackground, type RgbaImage } from '../core/image';
import { convertStill, SCREEN_HEIGHT, SCREEN_WIDTH, type StillKind, type StillSettings } from '../core/still';
import { samplePortrait, sampleStill } from '../samples';
import { Compare, DotView, type Pane } from './DotView';
import { messageOf, savePng } from './io';
import { Check, Choice, ErrorText, EyeControls, ImageSlot, PalettePanel, Warning } from './parts';
import { isSame, useVariantBase, variedOf, type VariantItem } from './variants';

const INITIAL: StillSettings = {
  kind: 'portrait',
  coarseness: 3,
  colors: 32,
  method: 'dominant',
  dither: false,
  eyeCoverage: 0.25,
};

const coarsenessOf = (s: StillSettings) => `${s.coarseness}倍`;
const colorsOf = (s: StillSettings) => `${s.colors}色`;
const methodOf = (s: StillSettings) => (s.method === 'average' ? '平均色' : '最も多い色');

/** 元の設定と、そこから1つずつ変えた見本 */
function variantsOf(s: StillSettings): VariantItem<StillSettings>[] {
  const coarse: StillSettings = { ...s, coarseness: s.coarseness === 4 ? 3 : s.coarseness + 1 };
  const colors: StillSettings = { ...s, colors: s.colors > 16 ? 16 : 32 };
  const method: StillSettings = { ...s, method: s.method === 'dominant' ? 'average' : 'dominant' };
  return [
    { name: '元の設定', text: `${coarsenessOf(s)}・${colorsOf(s)}・${methodOf(s)}`, settings: s },
    { name: '粗さだけ変更', text: coarsenessOf(coarse), settings: coarse },
    { name: '色数だけ変更', text: colorsOf(colors), settings: colors },
    { name: '縮小方法だけ変更', text: methodOf(method), settings: method },
  ];
}

/** 1つずつ部品に分け、変換の合間に画面の操作を受け付けられるようにする */
const Variant = memo(function Variant({ image, eyes, settings }: { image: RgbaImage; eyes?: RgbaImage; settings: StillSettings }) {
  const layers = useMemo(() => [{ image: convertStill(image, settings, eyes).dots }], [image, eyes, settings]);
  const { width, height } = layers[0].image;
  return <DotView label="" width={width} height={height} zoom={settings.coarseness} layers={layers} />;
});

export function StillPage() {
  const [image, setImage] = useState<RgbaImage>();
  const [eyes, setEyes] = useState<RgbaImage>();
  const [settings, setSettings] = useState(INITIAL);
  const [useEyes, setUseEyes] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [overlay, setOverlay] = useState(false);
  const [opacity, setOpacity] = useState(50);
  const [grid, setGrid] = useState(false);
  const [message, setMessage] = useState('');
  const patch = (p: Partial<StillSettings>) => setSettings((s) => ({ ...s, ...p }));
  const setKind = (kind: StillKind) => patch({ kind, colors: kind === 'still' ? 64 : 32 });

  const input = useDeferredValue(
    useMemo(() => ({ image, eyes: useEyes ? eyes : undefined, settings }), [image, eyes, useEyes, settings]),
  );
  const { result, error } = useMemo(() => {
    if (!input.image) return {};
    try {
      return { result: convertStill(input.image, input.settings, input.eyes) };
    } catch (e) {
      return { error: messageOf(e) };
    }
  }, [input]);
  const later = useDeferredValue(result ? input : null, null);
  const base = useVariantBase(settings, variantsOf);
  const variants = useMemo(() => (later ? variantsOf({ ...later.settings, ...variedOf(base) }) : []), [later, base]);

  const panes = useMemo((): Pane[] => {
    if (!result || !input.image) return [];
    const source = { image: input.image, rect: result.rect, smooth: true };
    const { dots } = result;
    if (overlay) {
      return [{ title: '元の絵に見本を重ねたもの', layers: [source, { image: dots, opacity: opacity / 100 }], probe: dots }];
    }
    return [{ title: '元の絵', layers: [source] }, { title: '見本', layers: [{ image: dots }], probe: dots }];
  }, [result, input, overlay, opacity]);
  const paletteImages = useMemo(() => (result ? [result.dots] : []), [result]);
  const filled = useMemo(() => !!image && hasFilledBackground(image), [image]);
  const smaller =
    result &&
    input.settings.kind === 'still' &&
    (result.image.width < SCREEN_WIDTH || result.image.height < SCREEN_HEIGHT);

  const loadSample = (kind: StillKind) => {
    const sample: { image: RgbaImage; eyes?: RgbaImage } = kind === 'still' ? sampleStill() : samplePortrait();
    setImage(sample.image);
    setEyes(sample.eyes);
    setKind(kind);
    setMessage('');
  };

  return (
    <main>
      <aside>
        <ImageSlot label="元の絵" image={image}
          onLoad={(img) => { setImage(img); setEyes(undefined); setMessage(''); }} onError={setMessage} />
        <Choice label="種類" value={settings.kind} onChange={setKind}
          options={[['portrait', '立ち絵（透過）'], ['still', 'スチル（816×624）']]} />
        <Choice label="粗さ" value={settings.coarseness} onChange={(coarseness) => patch({ coarseness })}
          options={[[2, '2倍'], [3, '3倍'], [4, '4倍']]} />
        <Choice label="色数" value={settings.colors} onChange={(colors) => patch({ colors })}
          options={[8, 16, 24, 32, 48, 64, 96, 128].map((n) => [n, String(n)] as const)} />
        <details>
          <summary>詳しい設定</summary>
          <Choice label="縮小方法" value={settings.method} onChange={(method) => patch({ method })}
            options={[['dominant', '最も多い色'], ['average', '平均色']]} />
          <Check label="ディザをかける" checked={settings.dither} onChange={(dither) => patch({ dither })} />
          <EyeControls use={useEyes} coverage={settings.eyeCoverage} onUse={setUseEyes}
            onCoverage={(eyeCoverage) => patch({ eyeCoverage })} />
          <ImageSlot label="目だけのレイヤー（元の絵と同じ大きさ）" small image={eyes}
            onLoad={(img) => { setEyes(img); setMessage(''); }} onClear={() => setEyes(undefined)} onError={setMessage} />
        </details>
        <div className="choices">
          <button type="button" onClick={() => loadSample('portrait')}>テスト用の立ち絵</button>
          <button type="button" onClick={() => loadSample('still')}>テスト用のスチル</button>
        </div>
      </aside>

      <section>
        <ErrorText>{message || error}</ErrorText>
        {filled && settings.kind === 'portrait' && (
          <Warning>
            背景が塗りつぶされているようです。このままだと背景も見本に入ります。立ち絵は、背景を透明にしたPNGで書き出し直してください。
          </Warning>
        )}
        {!image && <p className="empty">元の絵を読み込むと、ここに元の絵と見本が並びます。</p>}
        {result && (
          <>
            <div className="toolbar">
              <Choice label="表示倍率" value={zoom} onChange={setZoom} options={[[1, '実寸'], [2, '2倍'], [3, '3倍']]} />
              <Choice label="比べかた" value={overlay ? 1 : 0} onChange={(v) => setOverlay(v === 1)} options={[[0, '並べる'], [1, '重ねる']]} />
              <Check label="格子線" checked={grid} onChange={setGrid} />
              {overlay && (
                <label>見本の濃さ
                  <input type="range" min={0} max={100} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
                </label>
              )}
            </div>
            {smaller && <p className="note">元の絵が816×624より小さいため、見本も小さくなっています。</p>}
            {grid && input.settings.coarseness * zoom < 4 && <p className="note">格子線は、表示倍率を上げると出ます。</p>}
            <Compare panes={panes} width={result.dotsWidth} height={result.dotsHeight}
              zoom={input.settings.coarseness * zoom} grid={grid} />
            <h2>設定を変えた見本</h2>
            <div className="frames wide">
              {later?.image && variants.map(({ name, text, settings: s }) => (
                <button type="button" key={name} aria-pressed={isSame(s, settings)} onClick={() => patch(variedOf(s))}>
                  <Variant image={later.image!} eyes={later.eyes} settings={s} />
                  <strong>{name}</strong>
                  <span>{text}</span>
                </button>
              ))}
            </div>
            <small>押すと、その設定に切り替わります。青い枠が今の設定です。設定欄でここにない設定を選ぶと、それを元に見本を作り直します。</small>
          </>
        )}
      </section>

      <aside>
        {result ? (
          <>
            <div>
              <h2>持ち帰る</h2>
              <div className="stack">
                <button type="button" className="primary"
                  onClick={() => savePng(result.dots, `見本_${result.dotsWidth}x${result.dotsHeight}.png`).catch((e) => setMessage(messageOf(e)))}>
                  下敷きを保存
                </button>
              </div>
              <small>
                {result.dotsWidth}×{result.dotsHeight}、1ドット＝1画素です。CLIP STUDIO PAINTで同じ大きさのキャンバスを作り、別レイヤーに置いて使います。
                ゲームでは{input.settings.coarseness}倍に拡大し、{result.image.width}×{result.image.height}で表示する想定です。
              </small>
            </div>
            <PalettePanel images={paletteImages} fileName="見本パレット.aco" onError={setMessage} />
          </>
        ) : (
          <small>見本ができると、ここから下敷きとパレットを保存できます。</small>
        )}
      </aside>
    </main>
  );
}
