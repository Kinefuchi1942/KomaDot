import { hasFilledBackground, opaqueBounds, type RgbaImage } from './image';
import { cellLabel, type OwnCell } from './sheet';
import { enlargedBy, SCREEN_HEIGHT, SCREEN_WIDTH, type StillKind } from './still';

/** error = 規格に合わない、confirm = 意図した表現かもしれない */
export interface Finding {
  level: 'error' | 'confirm';
  text: string;
  colors?: number[];
}

function countTranslucent({ data }: RgbaImage): number {
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0 && data[i] < 255) n++;
  return n;
}

function colorsOf({ data }: RgbaImage): Set<number> {
  const colors = new Set<number>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 255) colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
  }
  return colors;
}

/** 最も多い値。同数なら大きいほう（足元では低い位置） */
function mostCommon(values: number[]): number {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

/** 本人が描いたコマを調べる。知らせるだけで、絵は変えない。 */
export function checkCells(cells: readonly (readonly OwnCell[])[]): Finding[] {
  const drawn = cells.flatMap((row, y) =>
    row.flatMap(({ state, image }, x) => (state === 'drawn' && image ? [{ label: cellLabel(y, x), image }] : [])),
  );
  if (drawn.length === 0) return [];
  const findings: Finding[] = [];

  for (const { label, image } of drawn) {
    const n = countTranslucent(image);
    if (n > 0) findings.push({ level: 'error', text: `「${label}」に半透明のドットが${n}個ある` });
  }

  const filled = drawn.filter(({ image }) => hasFilledBackground(image)).map(({ label }) => label);
  if (filled.length > 0) {
    findings.push({ level: 'confirm', text: `背景が塗られているかもしれない：${filled.join('、')}` });
  }

  const feet = drawn.flatMap(({ label, image }) => {
    const b = opaqueBounds(image, 1);
    return b ? [{ label, foot: b.y + b.height }] : [];
  });
  const usual = mostCommon(feet.map((f) => f.foot));
  for (const { label, foot } of feet) {
    if (foot === usual) continue;
    const gap = `${Math.abs(foot - usual)}ドット${foot < usual ? '高い' : '低い'}`;
    findings.push({ level: 'confirm', text: `「${label}」の足元が、ほかのコマより${gap}` });
  }

  if (drawn.length > 1) {
    const users = new Map<number, string[]>();
    for (const { label, image } of drawn) {
      for (const c of colorsOf(image)) users.set(c, [...(users.get(c) ?? []), label]);
    }
    for (const { label } of drawn) {
      const colors = [...users].filter(([, labels]) => labels.length === 1 && labels[0] === label).map(([c]) => c);
      if (colors.length > 0) {
        findings.push({ level: 'confirm', text: `「${label}」にしかない色が${colors.length}色ある`, colors });
      }
    }
  }

  const empty = cells.flat().filter((c) => c.state === 'empty').length;
  if (empty > 0) findings.push({ level: 'confirm', text: `まだ描いていないコマが${empty}個ある（保存すると透明になる）` });
  return findings;
}

/** 本人が描いた立ち絵・スチルを調べる。sample は、比べられる見本のドット数。 */
export function checkStill(
  image: RgbaImage, kind: StillKind, coarseness: number, sample?: { width: number; height: number },
): Finding[] {
  const findings: Finding[] = [];
  const confirm = (text: string) => findings.push({ level: 'confirm', text });

  const translucent = countTranslucent(image);
  if (translucent > 0) findings.push({ level: 'error', text: `半透明のドットが${translucent}個ある` });

  const already = coarseness > 1 ? enlargedBy(image) : 1;
  if (already > 1) confirm(`すでに${already}倍に拡大してあるかもしれない。そうなら、粗さで「1倍」を選ぶ`);

  if (sample && (sample.width !== image.width || sample.height !== image.height)) {
    confirm(`見本（${sample.width}×${sample.height}）と大きさが違う`);
  }
  const width = image.width * coarseness;
  const height = image.height * coarseness;
  if (width > SCREEN_WIDTH || height > SCREEN_HEIGHT) {
    confirm(`標準の画面（${SCREEN_WIDTH}×${SCREEN_HEIGHT}）からはみ出す`);
  } else if (kind === 'still' && (width < SCREEN_WIDTH || height < SCREEN_HEIGHT)) {
    confirm(`標準の画面（${SCREEN_WIDTH}×${SCREEN_HEIGHT}）より小さく、周りが空く`);
  }

  if (kind === 'portrait' && hasFilledBackground(image)) confirm('背景が塗られているかもしれない');
  if (kind === 'still') {
    let clear = 0;
    for (let i = 3; i < image.data.length; i += 4) if (image.data[i] === 0) clear++;
    if (clear > 0) confirm(`透明のドットが${clear}個ある（ゲームでは後ろが透けて見える）`);
  }
  return findings;
}
