import fs from 'node:fs';
import { launch, ROOT } from './cdp.mjs';
import { decode, encode, encodeIndexed } from './png.mjs';
const b = await launch('chrome', 9333);
await b.goto('http://localhost:5173/');
const files = await b.run(`
  const S = await import('/src/samples.ts'), io = await import('/src/ui/io.ts'), W = await import('/src/core/walk.ts');
  const out = {}, put = (n, c, t='image/png') => out[n] = c.toDataURL(t, .9);
  const mk = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); return c; };
  const w = S.sampleWalk();
  for (const k of W.WALK_KEYS) {
    const c = io.toCanvas(w.images[k]); put('walk/' + k, c);
    if (w.eyes[k]) put('walk/' + k + '-eyes', io.toCanvas(w.eyes[k]));
    put('white/' + k, mk(480, 480, x => { x.fillStyle = '#fff'; x.fillRect(0,0,480,480); x.drawImage(c,0,0); }));
    put('speck/' + k, mk(480, 480, x => { x.drawImage(c,0,0); x.fillStyle = '#888'; x.fillRect(4,470,3,3); }));
    // 絵の右側に長い剣（正面・背面とも体は x=240 が中心）
    put('sword/' + k, mk(480, 480, x => { x.drawImage(c,0,0); x.fillStyle = '#c8d0dc'; if (!k.startsWith('side')) x.fillRect(k.startsWith('back') ? 60 : 396, 200, 24, 200); }));
    put('small/' + k, mk(40, 40, x => x.drawImage(c,0,0,40,40)));
  }
  const p = S.samplePortrait(), pc = io.toCanvas(p.image); put('portrait', pc); put('portrait-eyes', io.toCanvas(p.eyes));
  const s = io.toCanvas(S.sampleStill().image); put('still', s); put('still-jpeg.jpg', s, 'image/jpeg');
  put('large', mk(4000, 6000, x => { x.imageSmoothingQuality='high'; x.drawImage(pc, 0, 400, 4000, 5200); }));
  put('still-small', mk(400, 300, x => x.drawImage(s,0,0,400,300)));
  put('empty', mk(500, 500, () => {}));
  put('soft', mk(600, 600, x => { const g = x.createRadialGradient(300,300,150,300,300,290); g.addColorStop(0,'rgba(200,60,60,1)'); g.addColorStop(1,'rgba(200,60,60,0)'); x.fillStyle = g; x.fillRect(0,0,600,600); }));
  put('flat', mk(300, 300, x => { x.imageSmoothingEnabled = false; ['#d04040','#f0c8a0','#3060b0','#202030'].forEach((c,i) => { x.fillStyle = c; x.fillRect(40+i*55, 30, 55, 240); }); }));
  return out;`);
for (const [n, url] of Object.entries(files)) {
  const f = `${ROOT}/input/${n}${n.endsWith('.jpg') ? '' : '.png'}`;
  fs.mkdirSync(f.replace(/\/[^/]+$/, ''), { recursive: true }); fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
}
const I = `${ROOT}/input/`, flat = decode(I + 'flat.png');
fs.writeFileSync(I + 'flat-indexed.png', encodeIndexed(flat)); fs.writeFileSync(I + 'flat-16bit.png', encode(flat, 16));
fs.writeFileSync(I + 'broken.png', 'this is not a png');
console.log(b.version, 'files', fs.readdirSync(I, { recursive: true }).length, 'errors', b.errors);
await b.close();
