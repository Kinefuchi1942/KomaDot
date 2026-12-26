import { useEffect, useRef } from 'react';
import type { RgbaImage } from '../core/image';
import { MESSAGE_BOX, messageY, SCREEN_HEIGHT, SCREEN_WIDTH, type MessagePosition } from '../core/still';
import { toCanvas } from './io';

interface Props {
  image: RgbaImage;
  /** 1ドットを、ゲーム画面の何画素で表示するか */
  coarseness: number;
  x: number;
  y: number;
  message: MessagePosition | 'none';
  background: string;
  /** 0 は、入りきらないときに縮めて全体を見せる */
  zoom: number;
}

const LINES = ['メッセージ枠に重なる部分を確かめるための文章です。', '顔や手など、見せたい所が隠れていませんか。'];

/** 標準のゲーム画面に絵とメッセージ枠を重ねる。枠の位置と大きさはMZの標準、見た目は目安。 */
export function GameScreen({ image, coarseness, x, y, message, background, zoom }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scale = zoom || 1;
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(toCanvas(image), x, y, image.width * coarseness, image.height * coarseness);
    if (message === 'none') return;
    const top = messageY(message);
    ctx.beginPath();
    ctx.roundRect(MESSAGE_BOX.x + 2, top + 2, MESSAGE_BOX.width - 4, MESSAGE_BOX.height - 4, 4);
    ctx.fillStyle = 'rgba(16, 24, 48, .75)';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = "26px 'Yu Gothic UI', 'Hiragino Sans', sans-serif";
    ctx.textBaseline = 'middle';
    LINES.forEach((line, i) => ctx.fillText(line, MESSAGE_BOX.x + 20, top + 34 + i * 36));
  }, [image, coarseness, x, y, message, background, scale]);

  const width = SCREEN_WIDTH * scale;
  const height = SCREEN_HEIGHT * scale;
  const ratio = window.devicePixelRatio || 1;
  return (
    <div className={`game-screen${zoom === 0 ? ' fit' : ''}`}>
      <canvas ref={ref} role="img" aria-label="ゲーム画面" width={width} height={height}
        style={zoom === 0 ? { width: width / ratio } : { width: width / ratio, height: height / ratio }} />
    </div>
  );
}
