import { useDeferredValue, useMemo, useState } from 'react';
import { hasFilledBackground, type RgbaImage } from '../core/image';
import { convertStill, SCREEN_HEIGHT, SCREEN_WIDTH, type StillKind, type StillSettings } from '../core/still';
import { samplePortrait, sampleStill } from '../samples';
import { messageOf } from './io';
import { Check, Choice, ErrorText, EyeControls, ImageSlot, Palette, Picture, Warning } from './parts';

const INITIAL: StillSettings = {
  kind: 'portrait',
  coarseness: 3,
  colors: 32,
  method: 'dominant',
  dither: false,
  eyeCoverage: 0.25,
};

export function StillPage() {
  const [image, setImage] = useState<RgbaImage>();
  const [eyes, setEyes] = useState<RgbaImage>();
  const [settings, setSettings] = useState(INITIAL);
  const [useEyes, setUseEyes] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<'side' | 'overlay'>('side');
  const [split, setSplit] = useState(50);
  const [loadError, setLoadError] = useState('');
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
  const reference = useMemo(
    () => result && { rect: result.rect, width: result.image.width, height: result.image.height },
    [result],
  );
  const sizeText =
    result && `${result.image.width}×${result.image.height}（${result.dotsWidth}×${result.dotsHeight}ドット）`;
  const smaller =
    result &&
    input.settings.kind === 'still' &&
    (result.image.width < SCREEN_WIDTH || result.image.height < SCREEN_HEIGHT);

  const filled = useMemo(() => !!image && hasFilledBackground(image), [image]);

  const loadSample = (kind: StillKind) => {
    const sample: { image: RgbaImage; eyes?: RgbaImage } = kind === 'still' ? sampleStill() : samplePortrait();
    setImage(sample.image);
    setEyes(sample.eyes);
    setKind(kind);
    setLoadError('');
  };

  return (
    <main>
      <aside>
        <ImageSlot
          label="元絵"
          image={image}
          onLoad={(img) => {
            setImage(img);
            setEyes(undefined);
            setLoadError('');
          }}
          onError={setLoadError}
        />
        <ImageSlot
          label="目だけのレイヤー（任意・元絵と同じ大きさ）"
          small
          image={eyes}
          onLoad={(img) => {
            setEyes(img);
            setLoadError('');
          }}
          onClear={() => setEyes(undefined)}
          onError={setLoadError}
        />
        <div className="choices">
          <button type="button" onClick={() => loadSample('portrait')}>テスト用の立ち絵</button>
          <button type="button" onClick={() => loadSample('still')}>テスト用のスチル</button>
        </div>
        <Choice label="種類" value={settings.kind} onChange={setKind}
          options={[['portrait', '立ち絵（透過）'], ['still', 'スチル（816×624）']]} />
        <Choice label="粗さ" value={settings.coarseness} onChange={(coarseness) => patch({ coarseness })}
          options={[[2, '2倍'], [3, '3倍'], [4, '4倍']]} />
        <Choice label="色数" value={settings.colors} onChange={(colors) => patch({ colors })}
          options={[8, 16, 24, 32, 48, 64, 96, 128].map((n) => [n, String(n)] as const)} />
        <Choice label="縮小方法" value={settings.method} onChange={(method) => patch({ method })}
          options={[['dominant', '最も多い色'], ['average', '平均色']]} />
        <Check label="ディザをかける" checked={settings.dither} onChange={(dither) => patch({ dither })} />
        <EyeControls use={useEyes} coverage={settings.eyeCoverage} onUse={setUseEyes}
          onCoverage={(eyeCoverage) => patch({ eyeCoverage })} />
      </aside>
      <section>
        <ErrorText>{loadError || error}</ErrorText>
        {filled && settings.kind === 'portrait' && (
          <Warning>
            背景が塗りつぶされているようです。このままだと背景も四角く出力されます。立ち絵は、背景を透明にしたPNGで書き出し直してください。
          </Warning>
        )}
        {!image && <p className="empty">元絵を読み込むと、ここに元絵と変換結果が並びます。</p>}
        {result && input.image && reference && (
          <>
            <div className="toolbar">
              <Choice label="表示倍率" value={zoom} onChange={setZoom} options={[[1, '実寸'], [2, '2倍'], [3, '3倍']]} />
              <Choice label="見比べ方" value={view} onChange={setView} options={[['side', '並べる'], ['overlay', '重ねる']]} />
            </div>
            {smaller && <p className="note">元絵が816×624より小さいため、出力も小さくなっています。</p>}
            {view === 'side' ? (
              <div className="compare">
                <figure>
                  <figcaption>元絵（出力と同じ大きさ）</figcaption>
                  <div className="checker"><Picture image={input.image} view={reference} zoom={zoom} label="元絵" /></div>
                </figure>
                <figure>
                  <figcaption>変換結果 {sizeText}</figcaption>
                  <div className="checker"><Picture image={result.image} zoom={zoom} label="変換結果" /></div>
                </figure>
              </div>
            ) : (
              <figure className="overlay">
                <figcaption>左：元絵　右：変換結果 {sizeText}</figcaption>
                <input type="range" aria-label="元絵と変換結果の境目" min={0} max={100} value={split}
                  onChange={(e) => setSplit(Number(e.target.value))} />
                <div className="checker">
                  <div style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
                    <Picture image={input.image} view={reference} zoom={zoom} label="元絵" />
                  </div>
                  <div style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
                    <Picture image={result.image} zoom={zoom} label="変換結果" />
                  </div>
                </div>
              </figure>
            )}
            <Palette colors={result.palette} />
          </>
        )}
      </section>
    </main>
  );
}
