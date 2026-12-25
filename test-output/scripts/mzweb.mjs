// 同じMZプロジェクトをChromeで動かし、歩行中の各コマをエンジンの内部状態と一緒に撮る
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { launch, ROOT, sleep } from './cdp.mjs'; import { decode, encode } from './png.mjs';
const base = `${ROOT}/mz/MZTest`, types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const f = path.join(base, decodeURIComponent(new URL(q.url, 'http://x').pathname)); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' }); r.end(d); }); }).listen(8123, '127.0.0.1');
const b = await launch('chrome', 9333);
await b.send('Emulation.setDeviceMetricsOverride', { width: 816, height: 624, deviceScaleFactor: 1, mobile: false });
await b.goto('http://127.0.0.1:8123/index.html'); await sleep(3000);
await b.run(`DataManager.setupNewGame();SceneManager.goto(Scene_Map)`); await sleep(3000); await b.run(`$gamePlayer.hideFollowers();$gamePlayer.refresh()`); await sleep(2500);
console.log(await b.run(`const s=SceneManager._scene._spriteset._characterSprites.at(-1);return {画像:$gamePlayer.characterName(),big:s._isBigCharacter,コマ幅:s.patternWidth(),コマ高:s.patternHeight()}`));
const crop = (img, x, y, w, h, z) => { const o = { width: w * z, height: h * z, data: new Uint8ClampedArray(w * h * z * z * 4) }; for (let j = 0; j < h * z; j++) for (let i = 0; i < w * z; i++) { const s = ((y + Math.floor(j / z)) * img.width + x + Math.floor(i / z)) * 4; o.data.set(img.data.subarray(s, s + 4), (j * o.width + i) * 4); } return o; };
const bounds = async (name) => { const s = await b.run(`const i=await createImageBitmap(await (await fetch('img/characters/'+encodeURIComponent(${JSON.stringify(name)})+'.png')).blob());const c=new OffscreenCanvas(i.width,i.height).getContext('2d');c.drawImage(i,0,0);return {width:i.width,height:i.height,data:[...c.getImageData(0,0,i.width,i.height).data]}`), big = name[0] === '$', w = s.width / (big ? 3 : 12), h = s.height / (big ? 4 : 8); let a = [99, 99, -1, -1]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (s.data[(y * s.width + w + x) * 4 + 3] > 127) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; return `幅${a[2] - a[0] + 1} 高さ${a[3] - a[1] + 1} 下の余白${h - 1 - a[3]}`; };
console.log('変換キャラ', await bounds('$Hero'), '/ 標準Actor1', await bounds('Actor1'), '/ Actor2', await bounds('Actor2'), '/ People1', await bounds('People1'));
const sheet = decode(`${base}/img/characters/$Hero.png`), tiles = [], vk = { Left: 37, Up: 38, Right: 39, Down: 40 }, row = { Down: 0, Left: 1, Right: 2, Up: 3 };
for (const d of ['Left', 'Up', 'Right', 'Down']) {
  const key = { key: 'Arrow' + d, code: 'Arrow' + d, windowsVirtualKeyCode: vk[d] }; await b.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key }); const seen = {};
  for (let i = 0; i < 40 && Object.keys(seen).length < 3; i++) {
    await sleep(30); await b.run('SceneManager.stop()'); await sleep(40);
    const s = await b.run(`const p=$gamePlayer;const sp=SceneManager._scene._spriteset._characterSprites.find(s=>s._character===p);return {pat:sp._frame.x/48,row:sp._frame.y/48,dir:p.direction(),mv:p.isMoving(),x:Math.round(sp.x),y:Math.round(sp.y),f:[sp._frame.x,sp._frame.y,sp._frame.width,sp._frame.height]}`);
    if (s.row === row[d] && !(s.pat in seen)) {
      const im = decode(await b.shot()); let ok = 0, n = 0; for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const q = ((row[d] * 48 + y) * 144 + s.pat * 48 + x) * 4; if (!sheet.data[q + 3]) continue; n++; const t = ((s.y - 48 + y) * im.width + s.x - 24 + x) * 4; if ([0, 1, 2].every((k) => Math.abs(sheet.data[q + k] - im.data[t + k]) < 6)) ok++; }
      seen[s.pat] = { 向き: s.dir, 枠: s.f.join(), 画素一致: `${((100 * ok) / n).toFixed(1)}%` }; tiles.push([row[d], s.pat, crop(im, s.x - 30, s.y - 54, 60, 60, 3)]);
    }
    await b.run('SceneManager._stopped=false; Graphics.startGameLoop&&Graphics.startGameLoop()');
  }
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key }); console.log(d, JSON.stringify(seen)); await sleep(400);
}
const out = { width: 540, height: 720, data: new Uint8ClampedArray(540 * 720 * 4) }; for (const [r, c, t] of tiles) for (let y = 0; y < 180; y++) out.data.set(t.data.subarray(y * 720, (y + 1) * 720), ((r * 180 + y) * 540 + c * 180) * 4); fs.writeFileSync(`${ROOT}/result/7-2-walk-frames.png`, encode(out));
await b.run('$gamePlayer.locate(8,6);$gamePlayer.setDirection(2)'); await sleep(600); await b.run('SceneManager.stop()'); await sleep(200);
const P = await b.run('return [$gamePlayer.screenX(),$gamePlayer.screenY()]'), std = decode(await b.shot('7-3-map.png'));
fs.writeFileSync(`${ROOT}/result/7-3-compare.png`, encode(crop(std, P[0] - 40, P[1] - 60, 130, 76, 6)));
console.log('エラー', b.errors.slice(0, 4)); await b.close(); srv.close();
