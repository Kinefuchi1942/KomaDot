import { useMemo, useState } from 'react';
import { toHex } from '../core/aco';
import { checkCells } from '../core/check';
import type { FlipRange, FlipRanges } from '../core/flip';
import type { RgbaImage } from '../core/image';
import {
  cellLabel, COLUMNS, emptyGrid, exportSheet, fillByMirror, identifyOwn, mirrorOf, ROW_LABELS, ROWS, splitSheet,
  type CellGrid, type CellState,
} from '../core/sheet';
import { walkFileName } from '../core/walk';
import { Compare, zoomFor, type Pane } from './DotView';
import { FlipRangePicker } from './FlipRangePicker';
import { messageOf, readPng, savePng } from './io';
import { Check, Choice, ErrorText } from './parts';
import { sourceLayer, SPEEDS, type WalkSampleState } from './walk';
import { Walker } from './Walker';
import { Thumb } from './WalkSamplePage';

const VIEW_SIZE = 336;
const STATE_LABELS: Record<CellState, string> = { drawn: '描いた', mirrored: '反転', empty: 'まだ' };
const CELL_COUNT = ROWS * COLUMNS;
const labelOf = (index: number) => cellLabel(Math.floor(index / COLUMNS), index % COLUMNS);

interface Own {
  dotSize: number;
  cells: CellGrid;
}

interface Pending {
  name: string;
  image: RgbaImage;
  /** 割り当て先のコマ。-1 は使わない */
  target: number;
}

interface Props {
  sample: WalkSampleState;
  /** 逆の一歩で反転する範囲。見本と共通 */
  flipRanges?: FlipRanges;
  onFlipRange: (side: 'front' | 'back', range?: FlipRange) => void;
}

export function WalkCheckPage({ sample, flipRanges, onFlipRange }: Props) {
  const [own, setOwn] = useState<Own>({ dotSize: 48, cells: emptyGrid() });
  const [noMirror, setNoMirror] = useState<ReadonlySet<number>>(new Set());
  const [pending, setPending] = useState<Pending[]>([]);
  const [selected, setSelected] = useState(1);
  const [overlay, setOverlay] = useState(false);
  const [opacity, setOpacity] = useState(50);
  const [showSource, setShowSource] = useState(false);
  const [grid, setGrid] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [interval, setInterval] = useState(250);
  const [background, setBackground] = useState('#6f9a5b');
  const [name, setName] = useState('character');
  const [message, setMessage] = useState('');
  const [over, setOver] = useState(false);

  const row = Math.floor(selected / COLUMNS);
  const column = selected % COLUMNS;
  const cells = useMemo(() => fillByMirror(own.cells, noMirror, flipRanges), [own, noMirror, flipRanges]);
  const images = useMemo(() => cells.map((r) => r.map((c) => c.image)), [cells]);
  const findings = useMemo(() => checkCells(cells), [cells]);
  const hasOwn = own.cells.flat().some(Boolean);
  const cell = cells[row][column];
  const sampleCell = sample.result?.cells[row][column] ?? null;
  const pair = mirrorOf(row, column);
  const pairCell = pair && own.cells[pair[0]][pair[1]];
  const canMirror = !own.cells[row][column] && !!pairCell;

  const load = async (files: File[]) => {
    if (files.length === 0) return;
    setMessage('');
    try {
      const loaded = await Promise.all(
        files.map(async (file) => {
          const image = await readPng(file, true);
          try {
            return { name: file.name, image, ...identifyOwn(image) };
          } catch (e) {
            throw new Error(`${file.name}：${messageOf(e)}`);
          }
        }),
      );
      const sheet = loaded.find((l) => l.kind === 'sheet');
      if (sheet) {
        if (loaded.length > 1) throw new Error('シートは1枚だけ選んでください。');
        setOwn({ dotSize: sheet.dotSize, cells: splitSheet(sheet.image, sheet.dotSize) });
        setPending([]);
        return;
      }
      const { dotSize } = loaded[0];
      if (loaded.some((l) => l.dotSize !== dotSize) || (hasOwn && own.dotSize !== dotSize)) {
        throw new Error('48×48と24×24のコマは混ぜられません。大きさをそろえるか、「すべて外す」を押してから読み込んでください。');
      }
      // 名前の順に、選んでいるコマから並べる
      loaded.sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true }));
      setPending(loaded.map((l, i) => ({ name: l.name, image: l.image, target: selected + i < CELL_COUNT ? selected + i : -1 })));
    } catch (e) {
      setMessage(messageOf(e));
    }
  };

  const targets = pending.map((p) => p.target).filter((t) => t >= 0);
  const duplicated = new Set(targets).size !== targets.length;
  const assign = () => {
    const next = own.cells.map((r) => [...r]);
    for (const { image, target } of pending) if (target >= 0) next[Math.floor(target / COLUMNS)][target % COLUMNS] = image;
    setOwn({ dotSize: pending[0].image.width, cells: next });
    setPending([]);
  };
  const remove = () =>
    setOwn((o) => ({ ...o, cells: o.cells.map((r, y) => r.map((c, x) => (y === row && x === column ? null : c))) }));

  const panes = useMemo((): Pane[] => {
    const source = showSource ? sourceLayer(sample, row, column) : null;
    const list: Pane[] = source ? [{ title: '元の絵', layers: [source] }] : [];
    if (overlay && sampleCell && cell.image) {
      list.push({
        title: '見本に自分のドットを重ねたもの',
        layers: [{ image: sampleCell }, { image: cell.image, opacity: opacity / 100 }],
      });
      return list;
    }
    // 粗さが違うと同じ場所のドットが対応しないため、色は大きさが同じときだけ示す
    if (sampleCell) {
      list.push({ title: '見本', layers: [{ image: sampleCell }], probe: sampleCell.width === own.dotSize ? sampleCell : undefined });
    }
    if (cell.image) {
      const title = cell.state === 'mirrored' ? '自分のドット（反転で補ったもの）' : '自分のドット';
      list.push({ title, layers: [{ image: cell.image }], probe: cell.image });
    }
    return list;
  }, [sample, sampleCell, cell, row, column, overlay, opacity, showSource, own.dotSize]);

  return (
    <main>
      <aside>
        <fieldset>
          <legend>コマ</legend>
          <div className="cells">
            {cells.flat().map(({ state, image }, i) => (
              <button type="button" key={i} className={state} aria-pressed={i === selected}
                aria-label={`${labelOf(i)}：${STATE_LABELS[state]}`} onClick={() => setSelected(i)}>
                {image && <Thumb image={image} dotSize={own.dotSize} label="" size={48} />}
                <span>{state === 'empty' ? labelOf(i).replace('・', '\n') : STATE_LABELS[state]}</span>
              </button>
            ))}
          </div>
          <small>上から 正面・左向き・右向き・背面（ツクールの下・左・右・上）</small>
        </fieldset>
        <label
          data-tour="check-load"
          className={`loader${over ? ' over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void load([...e.dataTransfer.files]); }}
        >
          自分のドットを読み込む
          <small>PNGを選ぶか、ここへドロップ。シート1枚でも、コマごとに何枚でも。描き途中でも使えます。</small>
          <input type="file" accept="image/png" multiple aria-label="自分のドットを読み込む"
            onChange={(e) => { void load([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </label>
        <small>シートを読み込むと、今あるコマはすべて置き換わります。</small>
        <div className="stack">
          {canMirror && (
            <Check label={`「${labelOf(selected)}」を反転で補う`} checked={!noMirror.has(selected)}
              onChange={(on) => setNoMirror((s) => { const n = new Set(s); if (on) n.delete(selected); else n.add(selected); return n; })} />
          )}
          {cell.state === 'drawn' && <button type="button" onClick={remove}>「{labelOf(selected)}」を外す</button>}
          {hasOwn && (
            <button type="button" onClick={() => { setOwn({ dotSize: 48, cells: emptyGrid() }); setNoMirror(new Set()); setPending([]); setMessage(''); }}>
              すべて外す
            </button>
          )}
        </div>
      </aside>

      <section>
        <ErrorText>{message}</ErrorText>
        {pending.length > 0 && (
          <div className="assign">
            <h2>どのコマに入れますか</h2>
            <ul>
              {pending.map((p, i) => (
                <li key={i}>
                  <Thumb image={p.image} dotSize={p.image.width} label="" size={48} />
                  <label>
                    {p.name}
                    <select value={p.target}
                      onChange={(e) => setPending((list) => list.map((q, j) => (j === i ? { ...q, target: Number(e.target.value) } : q)))}>
                      <option value={-1}>使わない</option>
                      {Array.from({ length: CELL_COUNT }, (_, t) => <option key={t} value={t}>{labelOf(t)}</option>)}
                    </select>
                  </label>
                </li>
              ))}
            </ul>
            {duplicated && <small className="alert">同じコマに2枚以上が選ばれています。</small>}
            <div className="choices">
              <button type="button" className="primary" disabled={duplicated || targets.length === 0} onClick={assign}>コマに入れる</button>
              <button type="button" onClick={() => setPending([])}>やめる</button>
            </div>
          </div>
        )}
        <div className="toolbar">
          <Choice label="比べかた" value={overlay ? 1 : 0} onChange={(v) => setOverlay(v === 1)} options={[[0, '並べる'], [1, '重ねる']]} />
          <Check label="格子線" checked={grid} onChange={setGrid} />
          <Check label="元の絵も出す" checked={showSource} onChange={setShowSource} />
          {overlay && (
            <label>自分のドットの濃さ
              <input type="range" min={0} max={100} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
            </label>
          )}
        </div>
        <h2>{labelOf(selected)}</h2>
        {panes.length > 0 && (
          <Compare panes={panes} width={own.dotSize} height={own.dotSize} zoom={zoomFor(VIEW_SIZE, own.dotSize)} grid={grid} />
        )}
        {cell.state === 'mirrored' && pairCell && (row === 0 || row === 3) && (
          <FlipRangePicker source={pairCell} cells={own.cells[row]} row={row} ranges={flipRanges}
            onChange={(range) => onFlipRange(row === 0 ? 'front' : 'back', range)} />
        )}
        {!cell.image && (
          <p className="empty">このコマの自分のドットはまだありません。CLIP STUDIO PAINTで描いたPNGを左から読み込んでください。</p>
        )}
        {!sampleCell && <small>このコマの見本はありません。見本がなくても、確認とシートの保存はできます。</small>}
        <p className="note">読み込んだドットの色や形は変えません。ツールがするのは、反転、整数倍の拡大、配置だけです。</p>
      </section>

      <aside data-tour="check-result">
        <div>
          <h2>歩かせる</h2>
          <div className="stage" style={{ background }}>
            {hasOwn ? (
              <>
                <div className="walkers">
                  {images.map((r, y) => r.some(Boolean) && (
                    <figure key={y}>
                      <Walker label={`${ROW_LABELS[y]}の歩行（実寸）`} row={r} dotSize={own.dotSize} zoom={48 / own.dotSize}
                        playing={playing} interval={interval} />
                    </figure>
                  ))}
                </div>
                <Walker label="選んだ向きの歩行（3倍）" row={images[row]} dotSize={own.dotSize} zoom={(48 / own.dotSize) * 3}
                  playing={playing} interval={interval} />
              </>
            ) : (
              <span>読み込むと、ここで歩きます。</span>
            )}
          </div>
          <small>上は実寸、下は選んだ向きの3倍です。あるコマだけで再生します。</small>
          <div className="toolbar">
            <button type="button" onClick={() => setPlaying((p) => !p)}>{playing ? '止める' : '歩かせる'}</button>
            <label>背景色 <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} /></label>
          </div>
          <Choice label="速さ" value={interval} onChange={setInterval} options={SPEEDS} />
        </div>
        {hasOwn && (
          <>
            <div>
              <h2>規格チェック</h2>
              <ul className="findings">
                <li className="ok">寸法：1コマ{own.dotSize}×{own.dotSize}</li>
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
            </div>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                savePng(exportSheet(images, own.dotSize), walkFileName(name)).catch((err) => setMessage(messageOf(err)));
              }}
            >
              <label>名前 <input value={name} onChange={(e) => setName(e.target.value)} /></label>
              <button type="submit" className="primary">ツクール用シートを保存</button>
              <small>{walkFileName(name)}（144×192）。img/characters に置いてください。</small>
            </form>
          </>
        )}
      </aside>
    </main>
  );
}
