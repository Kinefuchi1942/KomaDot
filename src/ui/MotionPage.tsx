import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { createImage, enlarge, hasFilledBackground, type RgbaImage } from '../core/image';
import {
  convertBase,
  defaultLines,
  generateMotion,
  isCellSized,
  motionSheet,
  PART,
  partMap,
  readBase,
  type BaseSettings,
  type Motion,
  type MotionFrame,
  type MotionSettings,
  type PartLines,
} from '../core/motion';
import { addToHistogram, type Histogram } from '../core/palette';
import { walkFileName } from '../core/walk';
import { sampleWalk } from '../samples';
import { messageOf, savePng } from './io';
import { Check, Choice, ErrorText, EyeControls, ImageSlot, Palette, Picture, Warning } from './parts';

const INITIAL: BaseSettings = { coarseness: 1, colors: 16, method: 'dominant', center: 'canvas', eyeCoverage: 0.25 };
const STEPS = [0, 1, 2, 1];

/** 部位番号ごとの表示色（なし・左足・右足・胴・左腕・右腕・頭） */
const PART_COLORS = [0, 0xf2b705, 0x2f9e44, 0x1f5fae, 0xe8590c, 0x9c36b5, 0xe03131];
const PART_NAMES: [number, string][] = [
  [PART.head, '頭'],
  [PART.torso, '胴'],
  [PART.armLeft, '腕（絵の左）'],
  [PART.armRight, '腕（絵の右）'],
  [PART.legLeft, '足（絵の左）'],
  [PART.legRight, '足（絵の右）'],
];
const LINE_LABELS: [keyof PartLines, string][] = [
  ['neck', '頭と体の境目'],
  ['waist', '体と足の境目'],
  ['hand', '腕の下端'],
  ['torsoLeft', '左の腕と胴の境目'],
  ['torsoRight', '胴と右の腕の境目'],
  ['center', '左右の足の境目'],
];
const hex = (rgb: number) => `#${rgb.toString(16).padStart(6, '0')}`;

/** 元のドットに部位の色を半分混ぜる */
function paintParts(dots: RgbaImage, lines: PartLines): RgbaImage {
  const out = createImage(dots.width, dots.height);
  partMap(dots, lines).forEach((part, p) => {
    if (!part) return;
    const c = PART_COLORS[part];
    [c >> 16, (c >> 8) & 255, c & 255].forEach((v, i) => (out.data[p * 4 + i] = (dots.data[p * 4 + i] + v) / 2));
    out.data[p * 4 + 3] = 255;
  });
  return out;
}

function paintRepairs({ dots, repairs }: MotionFrame): RgbaImage {
  const out = createImage(dots.width, dots.height);
  out.data.set(dots.data);
  repairs.forEach((r, p) => r && out.data.set([255, 0, 255, 255], p * 4));
  return out;
}

function MotionPreview({ cells, zoom }: { cells: RgbaImage[]; zoom: number }) {
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(timer);
  }, [playing]);
  return (
    <>
      <Picture image={cells[STEPS[tick % 4]]} zoom={zoom} label="動きのプレビュー" />
      <button type="button" className="play" onClick={() => setPlaying((p) => !p)}>
        {playing ? '止める' : '動かす'}
      </button>
    </>
  );
}

export function MotionPage() {
  const [image, setImage] = useState<RgbaImage>();
  const [eyes, setEyes] = useState<RgbaImage>();
  const [useEyes, setUseEyes] = useState(true);
  const [settings, setSettings] = useState(INITIAL);
  const [customLines, setCustomLines] = useState<PartLines>();
  const [motion, setMotion] = useState<Motion>('step');
  const [amount, setAmount] = useState<MotionSettings>({ bob: 1, lift: 2, swing: 1 });
  const [showParts, setShowParts] = useState(true);
  const [showRepairs, setShowRepairs] = useState(true);
  const [zoom, setZoom] = useState(5);
  const [background, setBackground] = useState('#6f9a5b');
  const [name, setName] = useState('character');
  const [loadError, setLoadError] = useState('');
  const patch = (p: Partial<BaseSettings>) => setSettings((s) => ({ ...s, ...p }));

  const load = (img: RgbaImage, eyeLayer?: RgbaImage) => {
    setImage(img);
    setEyes(eyeLayer);
    setCustomLines(undefined);
    setLoadError('');
  };

  const isDots = !!image && isCellSized(image);
  const filled = useMemo(() => !!image && hasFilledBackground(image), [image]);
  const input = useDeferredValue(
    useMemo(() => ({ image, eyes: useEyes ? eyes : undefined, settings }), [image, eyes, useEyes, settings]),
  );
  const { base, error } = useMemo(() => {
    if (!input.image) return {};
    try {
      return { base: isCellSized(input.image) ? readBase(input.image) : convertBase(input.image, input.settings, input.eyes) };
    } catch (e) {
      return { error: messageOf(e) };
    }
  }, [input]);

  const view = useMemo(() => {
    if (!base) return;
    const { dots, coarseness } = base;
    const lines = customLines ?? defaultLines(dots);
    const frames = generateMotion(dots, lines, motion, amount);
    const hist: Histogram = new Map();
    addToHistogram(hist, dots);
    return {
      lines,
      size: dots.width,
      cell: enlarge(dots, coarseness),
      parts: enlarge(paintParts(dots, lines), coarseness),
      cells: frames.map((f) => enlarge(f.dots, coarseness)),
      marked: frames.map((f) => enlarge(paintRepairs(f), coarseness)),
      repairs: frames.map((f) => f.repairs.reduce((sum, r) => sum + r, 0)),
      strip: motionSheet(frames.map((f) => f.dots), coarseness),
      sheet: motionSheet(frames.map((f) => f.dots), coarseness, 4),
      colors: [...hist.keys()],
    };
  }, [base, customLines, motion, amount]);

  const baseName = walkFileName(name).slice(1, -4);
  const save = (img: RgbaImage, file: string) => savePng(img, file).catch((e) => setLoadError(messageOf(e)));
  const amountChoice = (key: keyof MotionSettings, label: string, values: number[]) => (
    <Choice label={label} value={amount[key]} onChange={(v) => setAmount((a) => ({ ...a, [key]: v }))}
      options={values.map((n) => [n, n === 0 ? 'なし' : `${n}ドット`] as const)} />
  );

  return (
    <main>
      <aside>
        <ImageSlot label="正面のイラスト、または48×48のドット絵" image={image} onLoad={(img) => load(img)} onError={setLoadError} />
        <button
          type="button"
          onClick={() => {
            const sample = sampleWalk();
            load(sample.images.frontStand, sample.eyes.frontStand);
          }}
        >
          テスト用の正面絵を読み込む
        </button>
        {isDots ? (
          <small>48×48の画像なので、ドット絵として色も形も変えずに使います。</small>
        ) : (
          <>
            <ImageSlot label="目だけのレイヤー（任意・元絵と同じ大きさ）" small image={eyes}
              onLoad={(img) => {
                setEyes(img);
                setLoadError('');
              }}
              onClear={() => setEyes(undefined)} onError={setLoadError} />
            <Choice label="粗さ" value={settings.coarseness}
              onChange={(coarseness) => {
                patch({ coarseness });
                setCustomLines(undefined);
              }}
              options={[[1, '等倍（48×48）'], [2, '2倍（24×24）']]} />
            <Choice label="色数（透明を除く）" value={settings.colors} onChange={(colors) => patch({ colors })}
              options={[8, 12, 15, 16, 24, 32].map((n) => [n, String(n)] as const)} />
            <Choice label="縮小方法" value={settings.method} onChange={(method) => patch({ method })}
              options={[['dominant', '最も多い色'], ['average', '平均色']]} />
            <Choice label="左右の中心" value={settings.center} onChange={(center) => patch({ center })}
              options={[['canvas', 'キャンバスの中央'], ['pose', '絵の中央']]} />
            <EyeControls use={useEyes} coverage={settings.eyeCoverage} onUse={setUseEyes}
              onCoverage={(eyeCoverage) => patch({ eyeCoverage })} />
          </>
        )}
      </aside>
      <section>
        <ErrorText>{loadError || error}</ErrorText>
        {filled && (
          <Warning>背景が塗りつぶされているようです。背景も体の一部として動いてしまうため、背景を透明にしたPNGを使ってください。</Warning>
        )}
        {!image && <p className="empty">正面の絵を1枚読み込むと、待機と足踏みの下地を作ります。</p>}
        {view && (
          <>
            <div className="toolbar">
              <Choice label="表示倍率" value={zoom} onChange={setZoom} options={[[1, '実寸'], [3, '3倍'], [5, '5倍'], [8, '8倍']]} />
              <label>
                背景色 <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} />
              </label>
              <label>
                名前 <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            </div>

            <h2>1. ドット絵と部位分け</h2>
            <p className="note">
              先にドット絵を保存して手で直し、直した48×48のPNGを読み込み直すと、修正が全コマに反映されます。
            </p>
            <div className="results">
              <div>
                <div className="stage" style={{ background }}>
                  <Picture image={showParts ? view.parts : view.cell} zoom={zoom} label="ドット絵" />
                </div>
                <Check label="部位を色で示す" checked={showParts} onChange={setShowParts} />
              </div>
              <div className="lines">
                {LINE_LABELS.map(([key, label]) => (
                  <label className="range" key={key}>
                    {label}：{view.lines[key]}
                    <input type="range" min={0} max={view.size} value={view.lines[key]}
                      onChange={(e) => setCustomLines({ ...view.lines, [key]: Number(e.target.value) })} />
                  </label>
                ))}
                <button type="button" disabled={!customLines} onClick={() => setCustomLines(undefined)}>境目を初期値に戻す</button>
              </div>
              <ul className="legend">
                {PART_NAMES.map(([part, label]) => (
                  <li key={part}><i style={{ background: hex(PART_COLORS[part]) }} />{label}</li>
                ))}
              </ul>
            </div>
            <Palette colors={view.colors} />
            <div className="toolbar">
              <button type="button" onClick={() => save(view.cell, `${baseName}_dot.png`)}>{baseName}_dot.png を保存</button>
              <small>48×48。手直し用</small>
            </div>

            <h2>2. 動きの下地</h2>
            <div className="toolbar">
              <Choice label="動き" value={motion} onChange={setMotion} options={[['step', '足踏み'], ['idle', '待機']]} />
              {amountChoice('bob', '体の沈み', [0, 1, 2])}
              {motion === 'step' && amountChoice('lift', '足を上げる量', [1, 2, 3, 4])}
              {motion === 'step' && amountChoice('swing', '腕の振り', [0, 1, 2, 3])}
            </div>
            <div className="results">
              <div>
                <h2>プレビュー</h2>
                <div className="stage" style={{ background }}><MotionPreview cells={view.cells} zoom={zoom} /></div>
              </div>
              <div>
                <h2>3コマ（1→2→3→2の順に再生）</h2>
                <div className="stage" style={{ background }}>
                  <div className="walkers">
                    {(showRepairs ? view.marked : view.cells).map((cell, i) => (
                      <figure key={i}>
                        <Picture image={cell} zoom={zoom} label={`${i + 1}コマ目`} />
                        <figcaption>{i + 1}（要確認 {view.repairs[i]}）</figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
                <Check label="要確認のドットをピンクで示す（保存する画像には入りません）" checked={showRepairs} onChange={setShowRepairs} />
              </div>
            </div>
            <p className="note">
              ピンクは、部位が離れてツールが色を補った所と、穴が開いた所です。それ以外の崩れは拾えないので、全コマを目で確かめてください。
            </p>
            <div className="toolbar">
              <button type="button" className="primary" onClick={() => save(view.strip, `${baseName}_${motion}.png`)}>
                {baseName}_{motion}.png を保存
              </button>
              <small>3コマを横に並べた144×48。描き直しの下敷き用</small>
              <button type="button" onClick={() => save(view.sheet, `$${baseName}_${motion}.png`)}>
                ${baseName}_{motion}.png を保存
              </button>
              <small>4方向とも正面の144×192。ツクールでの動作確認用</small>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
