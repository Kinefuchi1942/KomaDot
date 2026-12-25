import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { hasFilledBackground, type RgbaImage } from '../core/image';
import { convertWalk, walkFileName, WALK_KEYS, type WalkImages, type WalkKey, type WalkSettings } from '../core/walk';
import { sampleWalk } from '../samples';
import { messageOf, savePng } from './io';
import { Choice, ErrorText, EyeControls, ImageSlot, Palette, Picture, Warning } from './parts';

const LABELS: Record<WalkKey, string> = {
  frontStand: '正面・立ち',
  frontStep: '正面・一歩',
  backStand: '背面・立ち',
  backStep: '背面・一歩',
  sideStand: '左向き・立ち',
  sideStep1: '左向き・一歩1',
  sideStep2: '左向き・一歩2',
};
const DIRECTION_LABELS = ['下', '左', '右', '上'];
const STEPS = [0, 1, 2, 1];

const INITIAL: WalkSettings = {
  coarseness: 1,
  colors: 16,
  method: 'dominant',
  center: 'canvas',
  eyeCoverage: 0.25,
};

type Slots = Partial<Record<WalkKey, RgbaImage>>;

function WalkPreview({ cells, zoom }: { cells: RgbaImage[][]; zoom: number }) {
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    if (!playing) return;
    // MVの標準速度では15フレーム（約0.25秒）ごとにコマが進む
    const timer = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(timer);
  }, [playing]);
  const column = playing ? STEPS[tick % 4] : 1;
  return (
    <>
      <div className="walkers">
        {cells.map((row, i) => (
          <figure key={i}>
            <Picture image={row[column]} zoom={zoom} label={`${DIRECTION_LABELS[i]}向きの歩行`} />
            <figcaption>{DIRECTION_LABELS[i]}</figcaption>
          </figure>
        ))}
      </div>
      <button type="button" className="play" onClick={() => setPlaying((p) => !p)}>
        {playing ? '止める' : '歩かせる'}
      </button>
    </>
  );
}

export function WalkPage() {
  const [images, setImages] = useState<Slots>({});
  const [eyes, setEyes] = useState<Slots>({});
  const [settings, setSettings] = useState(INITIAL);
  const [useEyes, setUseEyes] = useState(true);
  const [zoom, setZoom] = useState(3);
  const [background, setBackground] = useState('#6f9a5b');
  const [name, setName] = useState('character');
  const [loadError, setLoadError] = useState('');
  const patch = (p: Partial<WalkSettings>) => setSettings((s) => ({ ...s, ...p }));

  const input = useDeferredValue(
    useMemo(() => ({ images, eyes: useEyes ? eyes : {}, settings }), [images, eyes, useEyes, settings]),
  );
  const filled = useMemo(() => WALK_KEYS.filter((key) => images[key] && hasFilledBackground(images[key])), [images]);
  const missing = WALK_KEYS.filter((key) => !images[key]);
  const { result, error } = useMemo(() => {
    if (WALK_KEYS.some((key) => !input.images[key])) return {};
    try {
      return { result: convertWalk(input.images as WalkImages, input.settings, input.eyes) };
    } catch (e) {
      return { error: messageOf(e) };
    }
  }, [input]);

  return (
    <main>
      <aside>
        <button
          type="button"
          onClick={() => {
            const sample = sampleWalk();
            setImages(sample.images);
            setEyes(sample.eyes);
            setLoadError('');
          }}
        >
          テスト用の7枚を読み込む
        </button>
        <Choice label="粗さ" value={settings.coarseness} onChange={(coarseness) => patch({ coarseness })}
          options={[[1, '等倍（48×48）'], [2, '2倍（24×24）']]} />
        <Choice label="色数（全コマ共通）" value={settings.colors} onChange={(colors) => patch({ colors })}
          options={[8, 12, 16, 24, 32].map((n) => [n, String(n)] as const)} />
        <Choice label="縮小方法" value={settings.method} onChange={(method) => patch({ method })}
          options={[['dominant', '最も多い色'], ['average', '平均色']]} />
        <Choice label="左右の中心" value={settings.center} onChange={(center) => patch({ center })}
          options={[['canvas', 'キャンバスの中央'], ['pose', '立ちポーズの中央']]} />
        <small>歩くと左右に揺れるときは切り替えてください。体をキャンバスの左右中央に描けば「キャンバスの中央」で揺れません。</small>
        <EyeControls use={useEyes} coverage={settings.eyeCoverage} onUse={setUseEyes}
          onCoverage={(eyeCoverage) => patch({ eyeCoverage })} />
      </aside>
      <section>
        <h2>元絵7枚</h2>
        <p className="note">
          背景が透明なPNGを、7枚とも同じ大きさのキャンバスで用意し、体を左右の中央に描いてください。残り5コマは左右反転で補います。
        </p>
        <div className="slots">
          {WALK_KEYS.map((key) => (
            <div key={key}>
              <ImageSlot
                label={LABELS[key]}
                image={images[key]}
                onLoad={(img) => {
                  setImages((s) => ({ ...s, [key]: img }));
                  setEyes((s) => ({ ...s, [key]: undefined }));
                  setLoadError('');
                }}
                onError={setLoadError}
              />
              {!key.startsWith('back') && (
                <ImageSlot
                  label={`目（${LABELS[key]}）`}
                  small
                  image={eyes[key]}
                  onLoad={(img) => {
                    setEyes((s) => ({ ...s, [key]: img }));
                    setLoadError('');
                  }}
                  onClear={() => setEyes((s) => ({ ...s, [key]: undefined }))}
                  onError={setLoadError}
                />
              )}
            </div>
          ))}
        </div>
        <ErrorText>{loadError || error}</ErrorText>
        {filled.length > 0 && (
          <Warning>
            背景が塗りつぶされているようです（{filled.map((k) => LABELS[k]).join('、')}）。このままだと背景も四角く出力されます。背景を透明にしたPNGで書き出し直してください。
          </Warning>
        )}
        {missing.length > 0 && <p className="empty">あと{missing.length}枚：{missing.map((k) => LABELS[k]).join('、')}</p>}
        {result && (
          <>
            <div className="toolbar">
              <Choice label="表示倍率" value={zoom} onChange={setZoom} options={[[1, '実寸'], [2, '2倍'], [3, '3倍'], [5, '5倍']]} />
              <label>
                背景色 <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} />
              </label>
            </div>
            <div className="results">
              <div>
                <h2>歩行プレビュー</h2>
                <div className="stage" style={{ background }}>
                  <WalkPreview cells={result.cells} zoom={zoom} />
                </div>
              </div>
              <div>
                <h2>出力シート（144×192）</h2>
                <div className="stage" style={{ background }}>
                  <Picture image={result.sheet} zoom={zoom} label="出力シート" />
                </div>
              </div>
            </div>
            <Palette colors={result.palette} />
            <form
              className="toolbar"
              onSubmit={(e) => {
                e.preventDefault();
                savePng(result.sheet, walkFileName(name)).catch((err) => setLoadError(messageOf(err)));
              }}
            >
              <label>
                名前 <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <button type="submit" className="primary">{walkFileName(name)} を保存</button>
              <small>img/characters に置いてください</small>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
