import { WALK_KEYS, type WalkKey } from './core/walk';
import type { RgbaImage } from './core/image';

/**
 * 友人の絵が届くまでの、動作確認用の絵。目レイヤーには目だけを同じ位置に描く。
 * キャラは「長い三つ編みの花売り」のオリジナル。既存作品の衣装や髪飾りは写さない。
 */

type Ctx = CanvasRenderingContext2D;

const LINE = '#4a2a2c';
const SKIN = '#fde0c8';
const SKIN_SHADE = '#eeb49c';
const HAIR = '#9a5a38';
const HAIR_DARK = '#6e3a2a';
const HAIR_LIGHT = '#d99a62';
const DRESS = '#fbeedd';
const DRESS_SHADE = '#e2c3b4';
const CORAL = '#e8796a';
const JACKET = '#2f8478';
const JACKET_DARK = '#1f5c5a';
const JACKET_LIGHT = '#55ab98';
const BOOT = '#7a4a34';
const GOLD = '#f2c14e';

function render(width: number, height: number, draw: (ctx: Ctx) => void): RgbaImage {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.lineJoin = ctx.lineCap = 'round';
  draw(ctx);
  return ctx.getImageData(0, 0, width, height);
}

type Fill = string | CanvasGradient;

/** 塗り、その内側だけの影や光、輪郭線の順に描く */
function part(ctx: Ctx, d: string, fill: Fill, line: number, inside?: () => void): void {
  const path = new Path2D(d);
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (inside) {
    ctx.save();
    ctx.clip(path);
    inside();
    ctx.restore();
  }
  if (line > 0) stroke(ctx, d, LINE, line);
}

function stroke(ctx: Ctx, d: string, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(new Path2D(d));
}

function oval(ctx: Ctx, fill: Fill, x: number, y: number, rx: number, ry: number, line = 0, angle = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (line > 0) {
    ctx.strokeStyle = LINE;
    ctx.lineWidth = line;
    ctx.stroke();
  }
}

function vertical(ctx: Ctx, y0: number, y1: number, ...colors: string[]): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  return g;
}

function glow(ctx: Ctx, x: number, y: number, r: number, rgb: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function flower(ctx: Ctx, x: number, y: number, r: number, petal: string, line: number): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    oval(ctx, petal, x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * 0.5, r * 0.36, line, a);
  }
  oval(ctx, GOLD, x, y, r * 0.27, r * 0.27, line * 0.7);
}

/** 三つ編み。(x, y) から下へ編み目を重ね、先をリボンで結ぶ。sway は毛先の横ずれ */
function braid(ctx: Ctx, x: number, y: number, w: number, length: number, knots: number, line: number, sway = 0): void {
  const step = length / knots;
  const at = (t: number) => x + sway * t * t;
  const tipX = at(1);
  const tipY = y + length;
  part(ctx, `M${tipX - w * 0.2} ${tipY} C${tipX - w * 0.6} ${tipY + w * 0.6} ${tipX - w * 0.2} ${tipY + w} ${tipX + sway * 0.2} ${tipY + w * 1.4} C${tipX + w * 0.4} ${tipY + w} ${tipX + w * 0.6} ${tipY + w * 0.5} ${tipX + w * 0.2} ${tipY}Z`, HAIR, line);
  for (let i = knots - 1; i >= 0; i--) {
    const t = i / knots;
    const cx = at(t);
    const cy = y + i * step;
    const half = (w / 2) * (1 - t * 0.35);
    for (const s of i % 2 ? [1, -1] : [-1, 1]) {
      part(
        ctx,
        `M${cx - s * half * 0.35} ${cy + step * 1.25} C${cx + s * half * 0.5} ${cy + step * 1.2} ${cx + s * half * 1.15} ${cy + step * 0.7} ${cx + s * half} ${cy + step * 0.1} C${cx + s * half * 0.8} ${cy - step * 0.3} ${cx + s * half * 0.1} ${cy + step * 0.1} ${cx - s * half * 0.35} ${cy + step * 1.25}Z`,
        s < 0 ? HAIR : '#8a4e33',
        line,
        () => oval(ctx, HAIR_LIGHT, cx + s * half * 0.62, cy + step * 0.3, half * 0.2, step * 0.26, 0, s * 0.5),
      );
    }
  }
  const b = w * 0.62;
  for (const s of [-1, 1]) {
    part(ctx, `M${tipX} ${tipY} L${tipX + s * b} ${tipY - b * 0.5} Q${tipX + s * b * 1.15} ${tipY} ${tipX + s * b} ${tipY + b * 0.5}Z`, CORAL, line);
  }
  oval(ctx, CORAL, tipX, tipY, b * 0.28, b * 0.32, line);
}

/** 正面の目。s は外側の向き（左の目が -1） */
function eye(ctx: Ctx, x: number, y: number, rx: number, ry: number, s: number, detail: boolean): void {
  const X = (n: number) => x + s * rx * n;
  const Y = (n: number) => y + ry * n;
  part(ctx, `M${X(-1.1)} ${Y(-0.1)} C${X(-0.7)} ${Y(-1.1)} ${X(0.7)} ${Y(-1.15)} ${X(1.15)} ${Y(-0.2)} C${X(1.05)} ${Y(0.7)} ${X(0.5)} ${Y(1)} ${X(0)} ${Y(1)} C${X(-0.6)} ${Y(1)} ${X(-1)} ${Y(0.6)} ${X(-1.1)} ${Y(-0.1)}Z`, '#fffaf6', 0, () => {
    oval(ctx, vertical(ctx, Y(-0.9), Y(1), '#2b2558', '#4a56b4', '#9cc0f0'), x, y, rx * 0.8, ry * 1.02);
    if (detail) {
      oval(ctx, '#211c48', x, Y(-0.08), rx * 0.34, ry * 0.42);
      oval(ctx, 'rgba(200,228,255,.75)', x, Y(0.68), rx * 0.42, ry * 0.18);
      ctx.fillStyle = 'rgba(60,40,90,.28)';
      ctx.fillRect(x - rx * 1.3, Y(-1.2), rx * 2.6, ry * 0.65);
    }
  });
  oval(ctx, '#ffffff', x - rx * 0.3, Y(-0.4), rx * 0.27, ry * 0.24);
  if (detail) oval(ctx, '#ffffff', x + rx * 0.34, Y(0.36), rx * 0.12, ry * 0.1);
  // 上まつげは外側を太くする
  part(ctx, `M${X(-1.2)} ${Y(-0.05)} C${X(-0.75)} ${Y(-1.25)} ${X(0.7)} ${Y(-1.4)} ${X(1.5)} ${Y(-0.42)} C${X(1.35)} ${Y(-0.35)} ${X(1.25)} ${Y(-0.2)} ${X(1.2)} ${Y(0.05)} C${X(0.7)} ${Y(-0.95)} ${X(-0.6)} ${Y(-0.95)} ${X(-1.2)} ${Y(-0.05)}Z`, '#33203a', 0);
  if (detail) stroke(ctx, `M${X(-0.45)} ${Y(1.04)} Q${X(0.4)} ${Y(1.12)} ${X(0.95)} ${Y(0.62)}`, '#8a5150', rx * 0.08);
}

const CHIBI_HAIR = 'M240 30 C160 30 114 90 114 165 C114 230 128 268 158 294 Q240 312 322 294 C352 268 366 230 366 165 C366 90 320 30 240 30Z';

/** 2.5頭身。480×480のキャンバスで、足元は y=450、中心は x=240。左右の端は頭の幅に収める */
function chibi(ctx: Ctx, key: WalkKey): void {
  const side = key.startsWith('side');
  const back = key.startsWith('back');
  if (side) chibiSide(ctx, key === 'sideStep1' ? 1 : key === 'sideStep2' ? -1 : 0);
  else chibiFront(ctx, back, key.endsWith('Step'));
}

function boot(ctx: Ctx, x: number, bottom: number, toe: number, color = BOOT): void {
  part(ctx, `M${x - 18} ${bottom - 60} L${x + 18} ${bottom - 60} L${x + 20 + Math.max(0, toe)} ${bottom - 10} Q${x + 20 + Math.max(0, toe)} ${bottom} ${x + 12} ${bottom} L${x - 12} ${bottom} Q${x - 20 + Math.min(0, toe)} ${bottom} ${x - 20 + Math.min(0, toe)} ${bottom - 10}Z`, color, 7);
}

function chibiFront(ctx: Ctx, back: boolean, step: boolean): void {
  if (!back) part(ctx, CHIBI_HAIR, HAIR_DARK, 7);
  boot(ctx, 212, 446, 0);
  boot(ctx, 268, step ? 426 : 446, 0);

  const arm = (s: number, lift: number) => {
    const X = (n: number) => 240 + s * n;
    oval(ctx, SKIN, X(75), 362 - lift, 13, 15, 6);
    part(ctx, `M${X(30)} 288 C${X(52)} 286 ${X(66)} 308 ${X(90)} ${346 - lift} Q${X(76)} ${362 - lift} ${X(60)} ${356 - lift} L${X(34)} 326Z`, s < 0 ? JACKET : JACKET_DARK, 7);
  };
  const sway = step ? 8 : 0;
  part(ctx, `M208 286 L272 286 C280 336 ${304 + sway} 380 ${312 + sway} 408 Q240 430 ${168 + sway} 408 C${176 + sway} 380 200 336 208 286Z`, DRESS, 7, () => {
    part(ctx, `M262 300 C268 350 ${276 + sway} 390 ${278 + sway} 430 L340 430 L300 300Z`, DRESS_SHADE, 0);
    stroke(ctx, `M${160 + sway} 398 Q240 420 ${322 + sway} 398`, CORAL, 14);
  });
  arm(-1, step ? 0 : 6);
  arm(1, step ? 26 : 6);
  if (back) {
    part(ctx, 'M198 284 L282 284 L290 346 Q240 358 190 346Z', JACKET, 7);
  } else {
    part(ctx, 'M200 284 L226 284 L222 342 Q204 348 190 340Z', JACKET, 6);
    part(ctx, 'M280 284 L254 284 L258 342 Q276 348 290 340Z', JACKET_DARK, 6);
    oval(ctx, CORAL, 240, 300, 11, 10, 5);
  }

  if (back) {
    part(ctx, CHIBI_HAIR, HAIR, 7, () => {
      part(ctx, 'M330 60 C346 150 336 240 290 310 L380 310 L380 60Z', HAIR_DARK, 0);
      for (const x of [160, 200, 280, 320]) stroke(ctx, `M${240 + (x - 240) * 0.4} 60 Q${x} 160 ${240 + (x - 240) * 0.55} 290`, HAIR_DARK, 5);
      part(ctx, 'M136 124 Q200 84 300 104 Q310 118 300 130 Q210 108 140 156Z', HAIR_LIGHT, 0);
    });
    braid(ctx, 240, 268, 56, 84, 4, 5, step ? 12 : 0);
    flower(ctx, 150, 110, 34, '#ffffff', 4);
    return;
  }

  part(ctx, 'M146 170 C146 240 192 284 240 284 C288 284 334 240 334 170 C334 90 146 90 146 170Z', SKIN, 5, () => {
    part(ctx, 'M140 90 L340 90 L340 188 Q290 176 242 138 Q200 184 140 190Z', SKIN_SHADE, 0);
    glow(ctx, 172, 240, 24, '240,120,110', 0.6);
    glow(ctx, 308, 240, 24, '240,120,110', 0.6);
  });
  stroke(ctx, 'M230 256 Q240 264 250 256', '#a5504c', 5);
  part(ctx, 'M240 33 C165 33 118 90 118 172 C118 215 128 250 144 274 C156 246 156 215 160 182 C180 174 196 157 204 140 C204 152 202 162 198 172 C220 160 236 137 242 112 C250 140 268 162 290 174 C286 164 284 152 284 142 C294 158 306 174 322 182 C324 215 324 246 336 274 C352 250 362 215 362 172 C362 90 315 33 240 33Z', HAIR, 6, () => {
    part(ctx, 'M322 70 C338 130 326 200 336 280 L380 280 L380 70Z', HAIR_DARK, 0);
    stroke(ctx, 'M236 50 Q180 90 166 170 M250 50 Q300 90 316 170', HAIR_DARK, 5);
    part(ctx, 'M136 134 Q170 86 224 82 L218 98 Q176 104 144 152Z M258 82 Q300 88 330 124 L324 136 Q296 104 262 98Z', HAIR_LIGHT, 0);
  });
  braid(ctx, 304, 278, 40, 76, 3, 5);
  flower(ctx, 326, 104, 34, '#ffffff', 4);
}

/** 左向き。swing は手前の足の向き */
function chibiSide(ctx: Ctx, swing: number): void {
  boot(ctx, 240 + swing * 30, swing ? 438 : 446, -12, '#57342a');
  boot(ctx, 240 - swing * 34, 446, -12);
  const s = swing * 8;
  part(ctx, `M212 286 L268 286 C278 336 ${298 + Math.abs(s)} 380 ${304 + Math.abs(s)} 406 Q240 426 ${180 - Math.abs(s)} 406 C${190 - Math.abs(s)} 380 206 336 212 286Z`, DRESS, 7, () => {
    part(ctx, 'M256 300 C264 350 272 390 272 430 L340 430 L300 300Z', DRESS_SHADE, 0);
    stroke(ctx, `M${170 - Math.abs(s)} 396 Q240 416 ${314 + Math.abs(s)} 396`, CORAL, 14);
  });
  part(ctx, 'M208 284 L274 284 L282 340 Q246 352 214 342Z', JACKET_DARK, 7);
  const hand = 240 + swing * 38;
  oval(ctx, SKIN, hand, 364, 13, 15, 6);
  part(ctx, `M224 294 Q240 282 258 294 L${hand + 18} 350 Q${hand} 364 ${hand - 18} 350Z`, JACKET, 7);

  part(ctx, 'M250 30 C180 28 124 80 116 160 L150 178 L190 270 Q250 304 318 288 C352 266 366 230 366 165 C366 90 320 32 250 30Z', HAIR, 7, () => {
    part(ctx, 'M336 60 C340 160 320 240 250 300 L380 310 L380 60Z', HAIR_DARK, 0);
    stroke(ctx, 'M280 60 Q330 160 300 280', HAIR_DARK, 5);
    part(ctx, 'M270 82 Q318 96 340 140 L334 152 Q306 112 268 98Z', HAIR_LIGHT, 0);
  });
  part(ctx, 'M138 160 C136 190 134 204 126 214 C132 222 134 252 160 268 C190 286 236 284 262 250 L262 130 C220 90 146 100 138 160Z', SKIN, 5, () => {
    part(ctx, 'M120 90 L270 90 L270 260 L236 266 Q220 210 208 156 Q170 190 120 186Z', SKIN_SHADE, 0);
    glow(ctx, 186, 240, 24, '240,120,110', 0.6);
  });
  stroke(ctx, 'M142 254 Q150 258 157 253', '#a5504c', 5);
  part(ctx, 'M244 33 C174 33 122 84 118 164 C132 170 148 164 162 148 C162 160 158 170 152 182 C178 176 200 154 212 132 C210 175 216 222 234 270 C250 244 260 210 266 160 C270 100 268 44 244 33Z', HAIR, 6, () => {
    stroke(ctx, 'M240 48 Q176 90 160 160 M250 60 Q222 120 234 240', HAIR_DARK, 5);
    part(ctx, 'M142 126 Q180 82 236 82 L234 98 Q186 102 152 140Z', HAIR_LIGHT, 0);
  });
  braid(ctx, 326, 262, 46, 96, 4, 5, swing * 12);
}

function chibiEyes(ctx: Ctx, key: WalkKey): void {
  if (key.startsWith('side')) {
    eye(ctx, 166, 214, 12, 26, -1, false);
  } else {
    eye(ctx, 198, 214, 16, 27, -1, false);
    eye(ctx, 282, 214, 16, 27, 1, false);
  }
}

export interface WalkSample {
  images: Record<WalkKey, RgbaImage>;
  eyes: Partial<Record<WalkKey, RgbaImage>>;
}

export function sampleWalk(): WalkSample {
  const images = {} as Record<WalkKey, RgbaImage>;
  const eyes: Partial<Record<WalkKey, RgbaImage>> = {};
  for (const key of WALK_KEYS) {
    const hasEyes = !key.startsWith('back');
    images[key] = render(480, 480, (ctx) => {
      chibi(ctx, key);
      if (hasEyes) chibiEyes(ctx, key);
    });
    if (hasEyes) eyes[key] = render(480, 480, (ctx) => chibiEyes(ctx, key));
  }
  return { images, eyes };
}

function bustEyes(ctx: Ctx): void {
  eye(ctx, 412, 492, 43, 50, -1, true);
  eye(ctx, 588, 492, 43, 50, 1, true);
}

/** 1000×1300のバストアップ。顔の中心は x=500 */
function bust(ctx: Ctx): void {
  // 後ろ髪
  part(ctx, 'M500 100 C330 95 236 215 234 400 C232 560 226 690 262 800 C330 880 670 880 738 800 C774 690 768 560 766 400 C764 215 670 95 500 100Z', vertical(ctx, 100, 850, HAIR, HAIR_DARK), 9, () => {
    for (const x of [262, 292, 708, 738]) stroke(ctx, `M${x} 420 Q${x + (x < 500 ? -14 : 14)} 640 ${x + 8} 840`, '#542b24', 7);
  });
  // 首と胸元
  part(ctx, 'M438 630 L438 770 C420 815 340 830 290 850 L320 970 L500 1010 L680 970 L710 850 C660 830 580 815 562 770 L562 630Z', SKIN, 7, () => {
    part(ctx, 'M430 640 L570 640 L566 735 Q500 800 434 720Z', SKIN_SHADE, 0);
    stroke(ctx, 'M392 858 Q440 868 474 892 M608 858 Q560 868 526 892', SKIN_SHADE, 8);
  });
  // ワンピース
  part(ctx, 'M330 850 C340 930 410 975 500 980 C590 975 660 930 670 850 L760 1300 L240 1300Z', vertical(ctx, 860, 1300, '#fff6ea', DRESS, DRESS_SHADE), 8, () => {
    for (const [a, b] of [[430, 400], [470, 462], [540, 548], [580, 612]]) part(ctx, `M${a} 1130 Q${(a + b) / 2 - 8} 1210 ${b - 14} 1300 L${b + 16} 1300 Q${(a + b) / 2 + 6} 1210 ${a} 1130Z`, DRESS_SHADE, 0);
    stroke(ctx, 'M326 862 C342 948 410 996 500 1000 C590 996 658 948 674 862', CORAL, 20);
    stroke(ctx, 'M280 1115 Q500 1150 720 1115', CORAL, 30);
  });
  // 上着
  for (const s of [-1, 1]) {
    const X = (n: number) => 500 + s * n;
    part(ctx, `M${X(180)} 838 C${X(290)} 850 ${X(372)} 910 ${X(392)} 1040 L${X(420)} 1300 L${X(190)} 1300 C${X(168)} 1220 ${X(150)} 1130 ${X(158)} 1040 C${X(166)} 970 ${X(182)} 900 ${X(180)} 838Z`, vertical(ctx, 840, 1300, JACKET_LIGHT, JACKET, JACKET_DARK), 9, () => {
      part(ctx, `M${X(286)} 1060 C${X(278)} 1140 ${X(290)} 1230 ${X(300)} 1300 L${X(250)} 1300 C${X(252)} 1210 ${X(262)} 1120 ${X(286)} 1060Z`, JACKET_DARK, 0);
      stroke(ctx, `M${X(192)} 846 C${X(194)} 905 ${X(178)} 975 ${X(172)} 1044 C${X(166)} 1130 ${X(184)} 1220 ${X(206)} 1300`, GOLD, 7);
      stroke(ctx, `M${X(330)} 950 Q${X(352)} 1000 ${X(356)} 1060`, JACKET_LIGHT, 9);
    });
  }
  // 葉の首飾り
  stroke(ctx, 'M440 768 Q500 850 560 768', '#6b4634', 7);
  part(ctx, 'M500 806 C528 830 526 862 500 884 C474 862 472 830 500 806Z', JACKET_LIGHT, 5);
  stroke(ctx, 'M500 818 L500 872', JACKET_DARK, 4);

  // 顔
  part(ctx, 'M316 400 C314 520 326 580 378 630 C425 674 468 708 500 708 C532 708 575 674 622 630 C674 580 686 520 684 400 C682 250 318 250 316 400Z', SKIN, 7, () => {
    part(ctx, 'M300 240 L700 240 L700 640 Q668 560 662 462 Q610 440 572 436 Q526 380 502 290 Q470 400 396 452 Q360 458 342 474 Q338 560 318 640 L300 640Z', SKIN_SHADE, 0);
    glow(ctx, 380, 578, 58, '240,110,100', 0.5);
    glow(ctx, 620, 578, 58, '240,110,100', 0.5);
  });
  stroke(ctx, 'M498 572 L505 580', '#c57f6c', 6);
  // 閉じた口。下唇の影はドット化すると浮いた点になるため描かない
  stroke(ctx, 'M466 626 Q500 646 534 626', '#8a3f3e', 7);
  stroke(ctx, 'M364 424 Q408 398 452 416 M636 424 Q592 398 548 416', HAIR_DARK, 9);

  // 三つ編みへ集まる髪
  part(ctx, 'M664 600 C676 680 650 740 652 806 L748 806 C760 740 768 660 764 560Z', vertical(ctx, 560, 806, HAIR_DARK, HAIR), 7);
  // 前髪
  part(ctx, 'M512 108 C380 104 270 200 260 410 C256 530 268 640 306 740 C326 640 328 530 346 450 C372 430 392 402 404 372 C404 396 402 414 394 436 C444 402 484 340 500 262 C510 330 534 384 578 424 C572 402 568 384 568 364 C592 402 624 436 654 450 C672 530 674 640 694 740 C732 640 744 530 740 410 C732 200 650 112 512 108Z', vertical(ctx, 110, 740, '#8a4c32', '#a8663e', HAIR, '#b97648'), 8, () => {
    part(ctx, 'M684 190 C722 300 700 420 690 540 Q686 660 694 750 L770 750 L770 190Z', 'rgba(94,46,38,.6)', 0);
    for (const d of ['M500 124 Q500 200 498 268', 'M486 126 Q410 210 402 376', 'M466 128 Q340 220 340 460', 'M440 134 Q296 240 288 560', 'M516 124 Q556 210 572 370', 'M536 126 Q650 220 656 450', 'M562 132 Q712 240 714 560']) stroke(ctx, d, HAIR_DARK, 5);
    // 天使の輪
    part(ctx, 'M286 330 Q340 226 480 208 L474 232 L450 226 L442 250 L414 240 L398 268 L372 262 L350 302 L332 296 L306 356Z M520 208 Q640 220 704 312 L692 338 L668 292 L652 304 L628 258 L610 268 L586 238 L572 250 L548 228 L526 234Z', HAIR_LIGHT, 0);
    stroke(ctx, 'M352 262 Q400 226 462 216 M546 216 Q600 226 642 254', '#f6cd98', 6);
  });
  // 肩から前へ垂らした三つ編み
  braid(ctx, 700, 772, 104, 370, 6, 7, -26);
  // 花の髪飾り
  part(ctx, 'M700 300 Q768 316 790 380 Q722 372 700 300Z', JACKET_LIGHT, 6);
  flower(ctx, 690, 268, 66, '#ffffff', 6);
  flower(ctx, 734, 336, 38, '#ffd9cf', 5);
}

/** 線のはっきりしたバストアップ */
export function samplePortrait(): { image: RgbaImage; eyes: RgbaImage } {
  const image = render(1000, 1300, (ctx) => {
    bust(ctx);
    bustEyes(ctx);
  });
  return { image, eyes: render(1000, 1300, bustEyes) };
}

/** 夕暮れの花畑に立つ場面。なめらかな階調があり、平均色とディザの確認に使う */
export function sampleStill(): { image: RgbaImage } {
  // 毎回同じ絵になるよう、乱数の種を固定する
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const image = render(1632, 1248, (ctx) => {
    ctx.fillStyle = vertical(ctx, 0, 820, '#2f3270', '#8a4f8c', '#e57f7d', '#ffd394');
    ctx.fillRect(0, 0, 1632, 830);
    glow(ctx, 330, 640, 620, '255,226,160', 0.9);
    oval(ctx, '#fff6dc', 330, 640, 62, 62);
    // 雲
    for (let i = 0; i < 9; i++) {
      const x = random() * 1632;
      const y = 120 + random() * 400;
      for (let k = 0; k < 7; k++) oval(ctx, `rgba(255,${170 + k * 8},${160 + k * 4},.16)`, x + (k - 3) * 62, y + random() * 24, 90 + random() * 60, 14 + random() * 20);
    }
    // 遠くの山と街
    part(ctx, 'M0 740 L170 640 L330 720 L520 610 L760 740 L980 630 L1240 735 L1450 640 L1632 720 L1632 860 L0 860Z', vertical(ctx, 600, 840, '#6e4c88', '#c9797f'), 0);
    for (let x = 0; x < 1632; x += 34) {
      const h = 24 + random() * 62;
      ctx.fillStyle = '#5a3d70';
      ctx.fillRect(x, 822 - h, 30, h + 20);
      if (random() > 0.4) {
        ctx.fillStyle = '#ffd98a';
        ctx.fillRect(x + 8, 832 - h, 7, 9);
      }
    }
    // 花畑。手前ほど花を大きくする
    ctx.fillStyle = vertical(ctx, 815, 1248, '#a9875f', '#4f7a55', '#1f4a48');
    ctx.fillRect(0, 815, 1632, 433);
    for (let i = 0; i < 420; i++) {
      const t = i / 420;
      const x = random() * 1632;
      const y = 826 + t * t * 430;
      const r = 4 + t * 24;
      stroke(ctx, `M${x} ${y} Q${x + r * 0.3} ${y + r} ${x} ${y + r * 2.4}`, '#2d5f4c', 1 + t * 4);
      flower(ctx, x, y, r, ['#ffe9a8', '#ffffff', '#ffb9a8'][Math.floor(random() * 3)], 0);
    }
    ctx.save();
    ctx.translate(590, 40);
    ctx.scale(1.02, 1.02);
    bust(ctx);
    bustEyes(ctx);
    ctx.restore();
    // 夕日の色を全体にかぶせ、花びらを散らす
    glow(ctx, 330, 640, 900, '255,190,110', 0.28);
    for (let i = 0; i < 34; i++) {
      const r = 7 + random() * 13;
      const x = random() * 1632;
      const y = random() * 1200;
      const color = `rgba(255,${205 + Math.floor(random() * 40)},205,.9)`;
      const angle = random() * 3;
      const onFace = x > 900 && x < 1300 && y > 420 && y < 820;
      if (!onFace) oval(ctx, color, x, y, r, r * 0.55, 0, angle);
    }
  });
  return { image };
}
