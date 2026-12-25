import { WALK_KEYS, type WalkKey } from './core/walk';
import type { RgbaImage } from './core/image';

/** 友人の絵が届くまでの、動作確認用の簡単な絵。目レイヤーには目だけを同じ位置に描く。 */

type Ctx = CanvasRenderingContext2D;

const LINE = '#3a2430';
const SKIN = '#f8d3b4';
const HAIR = '#8a4b2f';
const HAIR_LIGHT = '#b46a3e';
const CLOTH = '#3f6fb5';
const CLOTH_DARK = '#2c4f86';
const BOOT = '#5b3a29';
const RIBBON = '#e0455a';

function render(width: number, height: number, draw: (ctx: Ctx) => void): RgbaImage {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.lineJoin = ctx.lineCap = 'round';
  draw(ctx);
  return ctx.getImageData(0, 0, width, height);
}

function shape(ctx: Ctx, fill: string, line: number, path: () => void): void {
  ctx.beginPath();
  path();
  ctx.fillStyle = fill;
  ctx.fill();
  if (line > 0) {
    ctx.lineWidth = line;
    ctx.strokeStyle = LINE;
    ctx.stroke();
  }
}

function eye(ctx: Ctx, x: number, y: number, rx: number, ry: number): void {
  shape(ctx, '#2b2340', 0, () => ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2));
  shape(ctx, '#3fa7a0', 0, () => ctx.ellipse(x, y + ry * 0.35, rx * 0.7, ry * 0.5, 0, 0, Math.PI * 2));
  shape(ctx, '#ffffff', 0, () => ctx.ellipse(x - rx * 0.3, y - ry * 0.45, rx * 0.35, ry * 0.25, 0, 0, Math.PI * 2));
}

/** 2.5頭身。480×480のキャンバスで、足元は y=450、中心は x=240 */
function chibi(ctx: Ctx, key: WalkKey): void {
  const side = key.startsWith('side');
  const back = key.startsWith('back');
  const box = (color: string, x: number, y: number, w: number, h: number, r: number) =>
    shape(ctx, color, 7, () => ctx.roundRect(x, y, w, h, r));

  if (side) {
    const swing = key === 'sideStep1' ? 34 : key === 'sideStep2' ? -34 : 0;
    const leg = (color: string, dx: number) => {
      shape(ctx, color, 7, () => {
        ctx.moveTo(218, 360);
        ctx.lineTo(262, 360);
        ctx.lineTo(262 + dx, 446);
        ctx.lineTo(204 + dx, 446);
        ctx.closePath();
      });
    };
    leg('#432a1e', -swing);
    leg(BOOT, swing);
    box(CLOTH, 196, 270, 88, 112, 24);
    shape(ctx, SKIN, 7, () => ctx.ellipse(240 - swing * 0.9, 336, 17, 34, swing / 60, 0, Math.PI * 2));
  } else {
    const step = key.endsWith('Step');
    box(BOOT, 190, 360, 44, step ? 86 : 86, 12);
    box(BOOT, 246, 360, 44, step ? 58 : 86, 12);
    box(CLOTH, 182, 270, 116, 112, 24);
    box(SKIN, 156, step ? 300 : 286, 30, 76, 15);
    box(SKIN, 294, step ? 272 : 286, 30, 76, 15);
    if (!back) shape(ctx, '#f3f0e6', 5, () => ctx.rect(224, 274, 32, 60));
  }

  // 頭と髪。リボンは絵の右側だけに付け、反転の影響を見えるようにする
  shape(ctx, HAIR, 7, () => ctx.ellipse(240, 160, 124, 130, 0, 0, Math.PI * 2));
  if (!back) {
    const cx = side ? 206 : 240;
    shape(ctx, SKIN, 5, () => ctx.ellipse(cx, 188, side ? 80 : 98, 84, 0, 0, Math.PI * 2));
    shape(ctx, HAIR, 0, () => {
      ctx.moveTo(cx - 100, 180);
      ctx.quadraticCurveTo(cx - 80, 70, cx + 20, 70);
      ctx.quadraticCurveTo(cx + 96, 80, cx + 100, 180);
      ctx.lineTo(cx + 60, 128);
      ctx.lineTo(cx + 20, 152);
      ctx.lineTo(cx - 20, 126);
      ctx.lineTo(cx - 56, 156);
      ctx.closePath();
    });
  }
  shape(ctx, HAIR_LIGHT, 0, () => ctx.ellipse(210, 72, 56, 14, -0.25, 0, Math.PI * 2));
  if (!side) box(RIBBON, back ? 128 : 304, 74, 48, 34, 10);
}

function chibiEyes(ctx: Ctx, key: WalkKey): void {
  if (key.startsWith('side')) {
    eye(ctx, 170, 196, 11, 25);
  } else {
    eye(ctx, 200, 198, 14, 25);
    eye(ctx, 280, 198, 14, 25);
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
  eye(ctx, 405, 440, 30, 46);
  eye(ctx, 595, 440, 30, 46);
}

/** 線のはっきりしたバストアップ */
export function samplePortrait(): { image: RgbaImage; eyes: RgbaImage } {
  const image = render(1000, 1300, (ctx) => {
    shape(ctx, HAIR, 10, () => ctx.roundRect(210, 150, 580, 850, 260));
    shape(ctx, CLOTH, 10, () => {
      ctx.moveTo(120, 1290);
      ctx.quadraticCurveTo(150, 860, 420, 830);
      ctx.lineTo(580, 830);
      ctx.quadraticCurveTo(850, 860, 880, 1290);
      ctx.closePath();
    });
    shape(ctx, CLOTH_DARK, 0, () => ctx.rect(480, 960, 40, 320));
    shape(ctx, SKIN, 8, () => ctx.roundRect(430, 680, 140, 220, 50));
    shape(ctx, SKIN, 8, () => ctx.ellipse(500, 450, 220, 270, 0, 0, Math.PI * 2));
    for (const x of [360, 640]) {
      const blush = ctx.createRadialGradient(x, 540, 5, x, 540, 60);
      blush.addColorStop(0, 'rgba(240,120,110,.6)');
      blush.addColorStop(1, 'rgba(240,120,110,0)');
      ctx.fillStyle = blush;
      ctx.fillRect(x - 60, 480, 120, 120);
    }
    shape(ctx, HAIR, 8, () => {
      ctx.moveTo(260, 480);
      ctx.quadraticCurveTo(280, 150, 520, 150);
      ctx.quadraticCurveTo(730, 160, 740, 480);
      ctx.lineTo(650, 310);
      ctx.lineTo(560, 380);
      ctx.lineTo(480, 300);
      ctx.lineTo(380, 390);
      ctx.closePath();
    });
    shape(ctx, HAIR_LIGHT, 0, () => ctx.ellipse(460, 230, 130, 22, -0.15, 0, Math.PI * 2));
    ctx.beginPath();
    ctx.arc(500, 570, 45, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.lineWidth = 8;
    ctx.stroke();
    shape(ctx, RIBBON, 8, () => ctx.roundRect(690, 250, 110, 70, 20));
    bustEyes(ctx);
  });
  return { image, eyes: render(1000, 1300, bustEyes) };
}

/** なめらかな階調のある夕景。平均色とディザの確認用 */
export function sampleStill(): { image: RgbaImage } {
  const image = render(1632, 1248, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 850);
    sky.addColorStop(0, '#2b2a5e');
    sky.addColorStop(0.55, '#c65d7b');
    sky.addColorStop(1, '#ffd08a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1632, 850);
    const sun = ctx.createRadialGradient(1100, 740, 40, 1100, 740, 340);
    sun.addColorStop(0, '#fff6d8');
    sun.addColorStop(0.25, 'rgba(255,225,150,.9)');
    sun.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(700, 380, 800, 470);
    const sea = ctx.createLinearGradient(0, 850, 0, 1248);
    sea.addColorStop(0, '#d98a7c');
    sea.addColorStop(1, '#26305e');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 850, 1632, 398);
    ctx.fillStyle = '#39305f';
    ctx.beginPath();
    ctx.moveTo(0, 850);
    ctx.lineTo(230, 610);
    ctx.lineTo(380, 720);
    ctx.lineTo(560, 560);
    ctx.lineTo(860, 850);
    ctx.fill();
    ctx.save();
    ctx.translate(170, 610);
    ctx.scale(1.35, 1.35);
    chibi(ctx, 'backStand');
    ctx.restore();
  });
  return { image };
}
