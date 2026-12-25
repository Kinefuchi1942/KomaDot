import type { RgbaImage } from '../core/image';

/**
 * PNGを読む。exact は本人が描いたドット用で、色の補正をせずファイルの値のまま読む。
 */
export async function readPng(file: File, exact = false): Promise<RgbaImage> {
  if (file.type !== 'image/png') throw new Error(`PNG画像を選んでください（${file.name}）。`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, exact ? { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } : {});
  } catch {
    throw new Error(`画像を読み込めませんでした（${file.name}）。`);
  }
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

const canvases = new WeakMap<RgbaImage, HTMLCanvasElement>();

/** 画像ごとに1度だけ作る。返した canvas には描き込まないこと */
export function toCanvas(img: RgbaImage): HTMLCanvasElement {
  let canvas = canvases.get(img);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const pixels = new ImageData(img.width, img.height);
    pixels.data.set(img.data);
    canvas.getContext('2d')!.putImageData(pixels, 0, 0);
    canvases.set(img, canvas);
  }
  return canvas;
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function savePng(img: RgbaImage, name: string): Promise<void> {
  const blob = await new Promise<Blob | null>((done) => toCanvas(img).toBlob(done, 'image/png'));
  if (!blob) throw new Error('PNGを作れませんでした。');
  saveBlob(blob, name);
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
