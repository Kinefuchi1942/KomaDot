import { useMemo, useState } from 'react';
import { checkStill } from '../core/check';
import { opaqueBounds, type RgbaImage } from '../core/image';
import {
  exportStill, padTo, placeOnScreen, type MessagePosition, type PortraitPlace, type StillKind, type StillSettings,
} from '../core/still';
import { Compare, type Pane } from './DotView';
import { GameScreen } from './GameScreen';
import { messageOf, savePng } from './io';
import { Check, Choice, ErrorText, Findings, ImageSlot } from './parts';
import type { StillSampleState } from './StillWorkspace';

const KIND_LABELS: Record<StillKind, string> = { portrait: '立ち絵', still: 'スチル' };

interface Own {
  image: RgbaImage;
  kind: StillKind;
  coarseness: number;
}

interface Props {
  sample: StillSampleState;
  /** 画面1の設定。読み込んだときの種類と粗さの初期値にする */
  settings: StillSettings;
}

function pictureFileName(name: string): string {
  return `${name.replace(/\.png$/i, '').replace(/[\\/:*?"<>|]/g, '').trim() || 'picture'}.png`;
}

export function StillCheckPage({ sample, settings }: Props) {
  const [own, setOwn] = useState<Own>();
  const [view, setView] = useState<'game' | 'compare' | 'overlay'>('game');
  const [zoom, setZoom] = useState(0);
  const [compareZoom, setCompareZoom] = useState(1);
  const [message, setMessage] = useState<MessagePosition | 'none'>('bottom');
  const [place, setPlace] = useState<PortraitPlace>({ horizontal: 'center', vertical: 'bottom' });
  const [background, setBackground] = useState('#6f9a5b');
  const [opacity, setOpacity] = useState(50);
  const [showSource, setShowSource] = useState(false);
  const [grid, setGrid] = useState(false);
  const [name, setName] = useState('picture');
  const [error, setError] = useState('');

  const { result, input } = sample;
  // 種類か粗さが違うと、同じ場所のドットが対応しない
  const matched = own && result && input.settings.kind === own.kind && input.settings.coarseness === own.coarseness ? result : undefined;
  const findings = useMemo(
    () => (own ? checkStill(own.image, own.kind, own.coarseness, matched?.dots) : []),
    [own, matched],
  );

  const load = (image: RgbaImage) => {
    if (!opaqueBounds(image, 1)) {
      setError('絵が見つかりません。全体が透明の画像です。');
      return;
    }
    setError('');
    // 描き直しの読み込みでは、この画面で選んだ種類と粗さを保つ
    setOwn((o) => ({ kind: o?.kind ?? settings.kind, coarseness: o?.coarseness ?? settings.coarseness, image }));
  };
  const patch = (p: Partial<Own>) => setOwn((o) => o && { ...o, ...p });

  const frameWidth = own ? Math.max(own.image.width, matched?.dotsWidth ?? 0) : 0;
  const frameHeight = own ? Math.max(own.image.height, matched?.dotsHeight ?? 0) : 0;
  const panes = useMemo((): Pane[] => {
    if (!own || view === 'game') return [];
    const mine = padTo(own.image, frameWidth, frameHeight);
    const list: Pane[] = [];
    const dots = matched && padTo(matched.dots, frameWidth, frameHeight);
    if (matched && input.image && showSource) {
      const cell = matched.rect.width / matched.dotsWidth;
      const rect = {
        x: matched.rect.x - Math.floor((frameWidth - matched.dotsWidth) / 2) * cell,
        y: matched.rect.y - (frameHeight - matched.dotsHeight) * cell,
        width: frameWidth * cell,
        height: frameHeight * cell,
      };
      list.push({ title: '元の絵', layers: [{ image: input.image, rect, smooth: true }] });
    }
    if (view === 'overlay' && dots) {
      list.push({ title: '見本に自分のドットを重ねたもの', layers: [{ image: dots }, { image: mine, opacity: opacity / 100 }], probe: mine });
      return list;
    }
    if (dots) list.push({ title: '見本', layers: [{ image: dots }], probe: dots });
    list.push({ title: '自分のドット', layers: [{ image: mine }], probe: mine });
    return list;
  }, [own, view, matched, input, showSource, opacity, frameWidth, frameHeight]);

  const width = own ? own.image.width * own.coarseness : 0;
  const height = own ? own.image.height * own.coarseness : 0;
  const at = own && placeOnScreen(width, height, own.kind, place);

  return (
    <main>
      <aside data-tour="still-check-load">
        <ImageSlot label="自分のドット" image={own?.image} exact onLoad={load}
          onClear={() => { setOwn(undefined); setError(''); }} onError={setError} />
        <small>下敷きと同じ、拡大前の大きさのPNGを入れてください。描き途中でも使えます。描き直したら、もう一度入れてください。</small>
        {own && (
          <>
            <Choice label="種類" value={own.kind} onChange={(kind) => patch({ kind })}
              options={[['portrait', '立ち絵（透過）'], ['still', 'スチル（不透過）']]} />
            <div>
              <Choice label="粗さ" value={own.coarseness} onChange={(coarseness) => patch({ coarseness })}
                options={[[1, '1倍'], [2, '2倍'], [3, '3倍'], [4, '4倍']]} />
              <small>ゲームで表示するときの拡大率です。すでに拡大してある絵は1倍にします。</small>
            </div>
          </>
        )}
      </aside>

      <section>
        <ErrorText>{error}</ErrorText>
        {!own && (
          <p className="empty">
            自分のドットはまだありません。CLIP STUDIO PAINTで描いたPNGを左から読み込むと、ゲーム画面に重ねて確かめられます。
          </p>
        )}
        {own && at && (
          <>
            <div className="toolbar">
              <Choice label="見かた" value={view} onChange={setView}
                options={[['game', 'ゲーム画面'], ['compare', '見本と並べる'], ['overlay', '見本に重ねる']]} />
              {view === 'game' ? (
                <Choice label="表示倍率" value={zoom} onChange={setZoom} options={[[0, '全体'], [1, '実寸'], [2, '2倍']]} />
              ) : (
                <>
                  <Choice label="表示倍率" value={compareZoom} onChange={setCompareZoom} options={[[1, '実寸'], [2, '2倍'], [3, '3倍']]} />
                  <Check label="格子線" checked={grid} onChange={setGrid} />
                  {matched && <Check label="元の絵も出す" checked={showSource} onChange={setShowSource} />}
                  {view === 'overlay' && matched && (
                    <label>自分のドットの濃さ
                      <input type="range" min={0} max={100} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
                    </label>
                  )}
                </>
              )}
            </div>
            {view === 'game' ? (
              <>
                <GameScreen image={own.image} coarseness={own.coarseness} {...at} message={message} background={background} zoom={zoom} />
                <div className="toolbar">
                  <Choice label="メッセージ枠" value={message} onChange={setMessage}
                    options={[['bottom', '下'], ['middle', '中'], ['top', '上'], ['none', 'なし']]} />
                  {own.kind === 'portrait' && (
                    <>
                      <Choice label="左右の位置" value={place.horizontal} onChange={(horizontal) => setPlace((p) => ({ ...p, horizontal }))}
                        options={[['left', '左'], ['center', '中央'], ['right', '右']]} />
                      <Choice label="上下の位置" value={place.vertical} onChange={(vertical) => setPlace((p) => ({ ...p, vertical }))}
                        options={[['bottom', '画面の下端'], ['above', '下の枠の上']]} />
                    </>
                  )}
                  <label>背景色 <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} /></label>
                </div>
                <p className="note">
                  この位置に出すには、ツクールの「ピクチャの表示」で原点を「左上」、座標をX {at.x}、Y {at.y}にします。
                </p>
                <small>
                  RPGツクールMZの標準の画面（816×624）です。「全体」は、入りきらないと縮めて表示します。ドットの見え方は「実寸」で確かめてください。
                  メッセージ枠の色と文字は目安で、ゲームの設定によって変わります。
                </small>
              </>
            ) : (
              <>
                {!matched && (
                  <p className="note">
                    {result
                      ? `見本は${KIND_LABELS[input.settings.kind]}・${input.settings.coarseness}倍、自分のドットは${KIND_LABELS[own.kind]}・${own.coarseness}倍なので、比べられません。種類と粗さをそろえてください。`
                      : '見本がありません。「1　見本を見る」で元の絵を読み込むと比べられます。見本がなくても、確認と保存はできます。'}
                  </p>
                )}
                {matched && (matched.dotsWidth !== own.image.width || matched.dotsHeight !== own.image.height) && (
                  <p className="note">見本と大きさが違うため、下端と左右の中央をそろえて表示しています。</p>
                )}
                {grid && own.coarseness * compareZoom < 4 && <p className="note">格子線は、表示倍率を上げると出ます。</p>}
                <Compare panes={panes} width={frameWidth} height={frameHeight} zoom={own.coarseness * compareZoom} grid={grid} />
              </>
            )}
            <p className="note">読み込んだドットの色や形は変えません。ツールがするのは、整数倍の拡大だけです。</p>
          </>
        )}
      </section>

      <aside data-tour="still-check-result">
        {own ? (
          <>
            <div>
              <h2>規格チェック</h2>
              <Findings size={`${own.image.width}×${own.image.height}（ゲームでは${width}×${height}）`} findings={findings} />
            </div>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                setError('');
                // 大きすぎるときの例外も、同じ場所に出す
                void (async () => savePng(exportStill(own.image, own.coarseness), pictureFileName(name)))()
                  .catch((err) => setError(messageOf(err)));
              }}
            >
              <label>名前 <input value={name} onChange={(e) => setName(e.target.value)} /></label>
              <button type="submit" className="primary">ツクール用の絵を保存</button>
              <small>{pictureFileName(name)}（{width}×{height}）。img/pictures に置いてください。</small>
            </form>
          </>
        ) : (
          <small>読み込むと、ここに規格チェックと保存ボタンが出ます。</small>
        )}
      </aside>
    </main>
  );
}
