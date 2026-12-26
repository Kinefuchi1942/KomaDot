// 画面テスト。起動中の http://localhost:5173/ をChromeで操作する： node test-output/scripts/ui.mjs [chrome|edge]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { launch, ROOT, sleep } from './cdp.mjs';
import { decode, encode } from './png.mjs';

const name = process.argv[2] ?? 'chrome', b = await launch(name, name === 'edge' ? 9334 : 9333), I = `${ROOT}/input/`;
const res = [];
const log = (id, ok, note = '') => { res.push({ id, ok, note }); console.log(ok ? '合格' : '不合格', id, typeof note === 'string' ? note : JSON.stringify(note)); };
const guard = async (id, f) => { try { await f(); } catch (e) { log(id, false, '実行エラー ' + e.message); } };
/** 「コマ」と「設定を変えた見本」のボタン。設定名（strong）の有無で見分ける */
const FRAMES = '.frames button:not(:has(strong))', VARIANTS = '.frames button:has(strong)';
const L = { frontStand: '正面・立ち', frontStep: '正面・一歩', backStand: '背面・立ち', backStep: '背面・一歩', sideStand: '左向き・立ち', sideStep1: '左向き・一歩1', sideStep2: '左向き・一歩2' };
const OWN = '自分のドットを読み込む';
const tmp = `${b.downloads}/own`; fs.mkdirSync(tmp, { recursive: true });

await b.goto('http://localhost:5173/');
await b.run(`window.vis=(s)=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length);window.wk=await import('/src/core/walk.ts');window.io=await import('/src/ui/io.ts')`);
const count = (s) => b.run(`return vis(${JSON.stringify(s)}).length`);
const texts = (s) => b.run(`return vis(${JSON.stringify(s)}).map(e=>e.textContent.trim())`);
const has = (label) => b.run(`return vis('canvas').some(c=>c.getAttribute('aria-label')===${JSON.stringify(label)})`);
const same = (x, y) => x.width === y.width && x.height === y.height && Buffer.compare(Buffer.from(x.data), Buffer.from(y.data)) === 0;
const pixels = (img) => ({ width: img.width, height: img.height, data: img.data });
/** 押して保存されたファイルの場所を返す */
const save = async (text) => {
  const before = new Map(fs.readdirSync(b.downloads).map((f) => [f, fs.statSync(`${b.downloads}/${f}`).mtimeMs]));
  await b.click(text);
  for (let i = 0; i < 40; i++) {
    await sleep(150);
    const f = fs.readdirSync(b.downloads).find((x) => x !== 'own' && !/crdownload|\.tmp$/.test(x) && before.get(x) !== fs.statSync(`${b.downloads}/${x}`).mtimeMs);
    if (f) { await sleep(150); return `${b.downloads}/${f}`; }
  }
  throw new Error('保存されない：' + text);
};
const pickMany = async (label, files) => {
  const o = await b.send('Runtime.evaluate', { expression: `vis('input[type=file]').find(i=>i.getAttribute('aria-label')===${JSON.stringify(label)})` });
  await b.send('DOM.setFileInputFiles', { files: files.map((f) => f.replaceAll('/', '\\')), objectId: o.result.objectId });
  await sleep(300); await b.settle();
};
const cut = (sheet, r, c, n = 48) => { const out = { width: n, height: n, data: new Uint8ClampedArray(n * n * 4) }; for (let y = 0; y < n; y++) out.data.set(sheet.data.subarray(((r * n + y) * sheet.width + c * n) * 4, ((r * n + y) * sheet.width + c * n + n) * 4), y * n * 4); return out; };
const loadDir = async (dir, keys) => { for (const k of keys) { await b.click(k.startsWith('front') ? '正面' : k.startsWith('side') ? '横' : '背面', '向き'); await b.pick(L[k], `${I}${dir}/${k}.png`); } };
const expected = (dir, keys, s) => b.run(`const im={};for(const k of ${JSON.stringify(keys)}) im[k]=await io.readPng(new File([await (await fetch('/test-output/input/${dir}/'+k+'.png')).blob()],k,{type:'image/png'}));
  const r=wk.convertWalk(im,${JSON.stringify({ coarseness: 1, colors: 16, method: 'dominant', center: 'canvas', eyeCoverage: 0.25, ...s })}).sheet;return {width:r.width,height:r.height,data:[...r.data]}`);

let sheet;
await guard('A1 正面2枚だけで動く', async () => {
  await loadDir('walk', ['frontStand', 'frontStep']);
  const labels = await texts(FRAMES);
  await b.shot(`${name}-A1.png`);
  const got = pixels(decode(await save('シートの下敷きを保存')));
  log('A1 正面2枚だけで動く', labels.length === 3 && !labels.some((t) => t.includes('まだ')) && (await has('動き')) && same(got, await expected('walk', ['frontStand', 'frontStep'], {})), labels);
  await b.click('背面', '向き'); log('A1b 絵のない向きは案内を出す', (await texts('p.empty')).some((t) => t.includes('この向きの絵')));
});
await guard('A2 7枚の下敷きシート', async () => {
  await loadDir('walk', Object.keys(L)); await b.click('正面', '向き');
  const file = await save('シートの下敷きを保存'); sheet = pixels(decode(file));
  log('A2 7枚の下敷きシート', sheet.width === 144 && sheet.height === 192 && same(sheet, await expected('walk', Object.keys(L), {})), file.split('/').at(-1));
  const one = await save('このコマの下敷きを保存'); log('A2b 1コマの下敷き', same(pixels(decode(one)), cut(sheet, 0, 1)), one.split('/').at(-1));
});
await guard('A3 パレットとGIF', async () => {
  const aco = fs.readFileSync(await save('パレットを保存（.aco）')), n = aco.readUInt16BE(2), used = new Set();
  for (let i = 0; i < sheet.data.length; i += 4) if (sheet.data[i + 3]) used.add([sheet.data[i], sheet.data[i + 1], sheet.data[i + 2]].join());
  const listed = new Set(Array.from({ length: n }, (_, i) => [6, 8, 10].map((k) => aco[4 + i * 10 + k - 4]).join()));
  log('A3 acoの色がシートの色と一致', n === used.size && [...used].every((c) => listed.has(c)), `${n}色`);
  const gif = fs.readFileSync(await save('動きをGIFで保存')).toString('base64');
  const r = await b.run(`const d=new ImageDecoder({type:'image/gif',data:Uint8Array.from(atob('${gif}'),c=>c.charCodeAt(0))});await d.tracks.ready;await d.completed;const o=[];for(let i=0;i<d.tracks.selectedTrack.frameCount;i++){const {image}=await d.decode({frameIndex:i});const c=new OffscreenCanvas(48,48),x=c.getContext('2d');x.imageSmoothingEnabled=false;x.drawImage(image,0,0,48,48);o.push({ms:image.duration/1000,w:image.displayWidth,data:[...x.getImageData(0,0,48,48).data]})}return {loop:d.tracks.selectedTrack.repetitionCount,o}`);
  const ok = r.o.length === 4 && [0, 1, 2, 1].every((c, i) => same({ width: 48, height: 48, data: r.o[i].data }, cut(sheet, 0, c)));
  log('A3b GIFがブラウザで再生でき、コマの順と画素が一致', ok && r.o.every((f) => f.ms === 250 && f.w === 384), { コマ: r.o.length, 繰り返し: r.loop === null || r.loop > 1e6 ? '無限' : r.loop });
});
await guard('A4 比べる・指す・設定違い', async () => {
  await b.click('元の絵と比べる'); const n = await count('.compare canvas');
  const p = await b.run(`const e=vis('.probe')[1];e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width*24.5/48,r.y+r.height*20.5/48]`);
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] }); await b.settle();
  const text = (await texts('.readout'))[0], i = (20 * 144 + 48 + 24) * 4, hex = '#' + [0, 1, 2].map((k) => sheet.data[i + k].toString(16).padStart(2, '0')).join('');
  await b.shot(`${name}-A4.png`);
  log('A4 指した場所の枠と色', n === 2 && (await count('.mark')) === 2 && text.includes('左から25、上から21') && text.includes(hex), text);
  const v = await texts(VARIANTS), chosen = () => b.run(`return vis(${JSON.stringify(VARIANTS)}).findIndex(e=>e.getAttribute('aria-pressed')==='true')`);
  const first = await chosen(); await b.clickEl(`vis(${JSON.stringify(VARIANTS)})[3]`);
  const small = pixels(decode(await save('シートの下敷きを保存')));
  log('A4b 並びを変えずに、設定違いの見本に切り替わる', v.length === 4 && first === 0 && (await chosen()) === 3 && (await texts(VARIANTS)).join() === v.join() && same(small, await expected('walk', Object.keys(L), { coarseness: 2 })), v);
  await b.click('48×48', '粗さ'); await b.click('コマと動き');
});
await guard('B1 シートの往復', async () => {
  await b.click('2　自分のドットを確かめる'); await pickMany(OWN, [await (async () => { const f = `${tmp}/sheet.png`; fs.writeFileSync(f, encode(sheet)); return f; })()]);
  const states = await texts('.cells button'); await b.shot(`${name}-B1.png`);
  const out = await save('ツクール用シートを保存');
  log('B1 描いたシートが全画素そのまま出る', states.every((t) => t === '描いた') && same(pixels(decode(out)), sheet), out.split('/').at(-1));
  await b.click('重ねる', '比べかた'); await b.shot(`${name}-B1-overlay.png`); log('B1b 重ねて比べられる', await has('見本に自分のドットを重ねたもの')); await b.click('並べる', '比べかた');
});
await guard('B2 コマごとの割り当てと反転', async () => {
  await b.click('すべて外す');
  const files = [0, 1].map((c) => { const f = `${tmp}/koma_${c + 1}.png`; fs.writeFileSync(f, encode(cut(sheet, 0, c))); return f; });
  await b.clickEl(`vis('.cells button')[0]`); await pickMany(OWN, files);
  const guess = await b.run(`return vis('.assign select').map(s=>s.selectedOptions[0].textContent)`); await b.shot(`${name}-B2-assign.png`);
  await b.click('コマに入れる'); const states = await texts('.cells button');
  await b.shot(`${name}-B2.png`);
  const out = pixels(decode(await save('ツクール用シートを保存')));
  log('B2 名前順に割り当て、反転で補う', guess.join() === '正面・一歩,正面・立ち' && states.slice(0, 3).join() === '描いた,描いた,反転' && states.slice(3).join().replaceAll('\n', '・') === '左向き・一歩1,左向き・立ち,左向き・一歩2,右向き・一歩1,右向き・立ち,右向き・一歩2,背面・一歩,背面・立ち,背面・逆の一歩' && [0, 1, 2].every((c) => same(cut(out, 0, c), cut(sheet, 0, c))) && cut(out, 1, 1).data.every((v) => v === 0), { guess, states });
  await b.clickEl(`vis('.cells button')[2]`); await b.clickEl(`vis('.stack .check input')[0]`);
  log('B2b 反転をやめられる', (await texts('.cells button'))[2].replace('\n', '・') === '正面・逆の一歩');
});
await guard('B3 規格チェック', async () => {
  await b.click('すべて外す');
  fs.writeFileSync(`${tmp}/big.png`, encode({ width: 50, height: 48, data: new Uint8ClampedArray(50 * 48 * 4).fill(255) })); await pickMany(OWN, [`${tmp}/big.png`]);
  const err = (await texts('[role=alert]'))[0] ?? '';
  const bad = { ...sheet, data: new Uint8ClampedArray(sheet.data) }; bad.data.set([10, 20, 30, 128], (2 * 144 + 70) * 4); fs.writeFileSync(`${tmp}/bad.png`, encode(bad)); await pickMany(OWN, [`${tmp}/bad.png`]);
  const found = await texts('.findings li'); await b.shot(`${name}-B3.png`);
  log('B3 寸法違いは読み込まず、半透明は誤りとして出す', err.includes('50×48') && found.some((t) => t.startsWith('誤り') && t.includes('正面・立ち')) && (await count('[role=alert]')) === 0, { err, found });
});
await guard('B4 色の情報付きPNGの色を変えない', async () => {
  const png = encode(sheet), body = Buffer.alloc(8); body.write('gAMA', 0, 'latin1'); body.writeUInt32BE(100000, 4);
  const crc = Buffer.alloc(4), len = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body)); len.writeUInt32BE(4);
  fs.writeFileSync(`${tmp}/gamma.png`, Buffer.concat([png.subarray(0, 33), len, body, crc, png.subarray(33)])); await pickMany(OWN, [`${tmp}/gamma.png`]);
  log('B4 色の情報付きPNGの色を変えない', same(pixels(decode(await save('ツクール用シートを保存'))), sheet));
});
await guard('B5 24×24', async () => {
  const half = await expected('walk', Object.keys(L), { coarseness: 2 }); half.data = new Uint8ClampedArray(half.data); fs.writeFileSync(`${tmp}/half.png`, encode(half)); await pickMany(OWN, [`${tmp}/half.png`]);
  const out = pixels(decode(await save('ツクール用シートを保存'))); let bad = 0;
  for (let y = 0; y < 192; y++) for (let x = 0; x < 144; x++) for (let k = 0; k < 4; k++) if (out.data[(y * 144 + x) * 4 + k] !== half.data[((y >> 1) * 72 + (x >> 1)) * 4 + k]) bad++;
  log('B5 24×24のシートは2倍で出る', out.width === 144 && bad === 0);
});
await guard('C1 立ち絵の下敷き', async () => {
  await b.click('立ち絵・スチル'); await b.click('1　見本を見る'); await b.pick('元の絵', `${I}portrait.png`); await sleep(500); await b.shot(`${name}-C1.png`);
  const f = await save('下敷きを保存'), d = decode(f), src = decode(`${I}portrait.png`);
  // 余白を除いた絵を高さ624に縮め、粗さ3で割った寸法になる
  let left = src.width, right = -1, top = src.height, bottom = -1;
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) if (src.data[(y * src.width + x) * 4 + 3] >= 128) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  const width = Math.ceil(((right - left + 1) * 624) / (bottom - top + 1) / 3 - 1e-6);
  log('C1 立ち絵の下敷きは拡大前の寸法', d.height === 208 && d.width === width, f.split('/').at(-1));
  await b.click('歩行キャラ'); await b.click('2　自分のドットを確かめる'); log('C2 切り替えても読み込んだドットが残る', (await count('.cells button.drawn')) === 12);
});
await guard('C4 立ち絵の確認画面', async () => {
  await b.click('立ち絵・スチル'); await b.click('1　見本を見る');
  const dots = pixels(decode(await save('下敷きを保存')));
  await b.click('2　自分のドットを確かめる'); const f = `${tmp}/portrait.png`; fs.writeFileSync(f, encode(dots)); await b.pick('自分のドット', f);
  const screen = () => b.run(`const c=vis('canvas').find(c=>c.getAttribute('aria-label')==='ゲーム画面');return {width:c.width,height:c.height,data:[...c.getContext('2d').getImageData(0,0,c.width,c.height).data]}`);
  await b.shot(`${name}-C4.png`); await b.click('なし', 'メッセージ枠'); const s = await screen(), left = Math.floor((816 - dots.width * 3) / 2); let bad = 0;
  for (let y = 0; y < 624; y++) for (let x = 0; x < 816; x++) { const u = Math.floor((x - left) / 3), v = Math.floor(y / 3), i = (v * dots.width + u) * 4, on = u >= 0 && u < dots.width && dots.data[i + 3] === 255; for (let k = 0; k < 3; k++) if (s.data[(y * 816 + x) * 4 + k] !== (on ? dots.data[i + k] : [0x6f, 0x9a, 0x5b][k])) bad++; }
  log('C4 ゲーム画面に3倍で、画素がそのまま出る', s.width === 816 && s.height === 624 && bad === 0, `違う値 ${bad}個`);
  await b.click('下', 'メッセージ枠'); await b.click('右', '左右の位置'); log('C4b 右に置いた座標', (await texts('.note')).some((t) => t.includes(`X ${816 - dots.width * 3}、Y 0`)));
  const out = decode(await save('ツクール用の絵を保存')); bad = 0;
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) for (let k = 0; k < 4; k++) if (out.data[(y * out.width + x) * 4 + k] !== dots.data[(Math.floor(y / 3) * dots.width + Math.floor(x / 3)) * 4 + k]) bad++;
  log('C4c 保存した絵は、3倍に拡大しただけ', out.width === dots.width * 3 && out.height === dots.height * 3 && bad === 0);
  await b.click('見本と並べる'); await b.shot(`${name}-C4-compare.png`); const side = (await has('見本')) && (await has('自分のドット')); await b.click('見本に重ねる'); log('C4d 見本と比べられる', side && (await has('見本に自分のドットを重ねたもの')));
  await b.click('4倍', '粗さ'); log('C4e 粗さが違うと比べず、理由を出す', !(await has('見本に自分のドットを重ねたもの')) && (await texts('.note')).some((t) => t.includes('比べられません')));
  await b.click('ゲーム画面'); const big = `${tmp}/portrait3.png`; fs.writeFileSync(big, encode(pixels(out))); await b.pick('自分のドット', big); const found = await texts('.findings li');
  log('C4f 拡大済みの絵を知らせる', found.some((t) => t.includes('すでに3倍')) && found.some((t) => t.includes('はみ出す')), found);
  await b.click('ツクール用の絵を保存'); await b.click('1　見本を見る'); await b.click('歩行キャラ');
});
await guard('C5 スチルの確認画面', async () => {
  await b.click('立ち絵・スチル'); await b.click('1　見本を見る'); await b.click('テスト用のスチル'); await sleep(1500); const f = `${tmp}/still.png`; fs.copyFileSync(await save('下敷きを保存'), f);
  await b.click('2　自分のドットを確かめる'); await b.click('外す'); await b.pick('自分のドット', f); await b.shot(`${name}-C5.png`);
  const found = await texts('.findings li'); log('C5 スチルは816×624で、指摘なし', found.length === 2 && found[0].includes('816×624') && (await texts('.note')).some((t) => t.includes('X 0、Y 0')), found);
  await b.click('1　見本を見る'); await b.click('歩行キャラ');
});
await guard('C3 大きな絵', async () => {
  await b.click('立ち絵・スチル'); await b.click('1　見本を見る'); await b.pick('元の絵', `${I}large.png`); await sleep(6000);
  await b.run(`window.gaps=[];let p=performance.now();const f=()=>{const n=performance.now();gaps.push(n-p);p=n;requestAnimationFrame(f)};requestAnimationFrame(f)`);
  await b.click('16', '色数'); await sleep(6000); const worst = Math.round(await b.run('return Math.max(...gaps)'));
  log('C3 大きな絵（4000×6000）の設定変更で、続けて止まるのは1.5秒未満', worst < 1500, `最長${worst}ms`); await b.click('歩行キャラ');
});
await guard('D1 幅', async () => {
  await b.click('1　見本を見る'); const over = [];
  for (const w of [1280, 900, 600]) { await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false }); await b.settle(); for (const m of ['歩行キャラ', '立ち絵・スチル']) for (const t of ['1　見本を見る', '2　自分のドットを確かめる']) { await b.click(m); await b.click(t); if (await b.run('return document.documentElement.scrollWidth>innerWidth')) over.push(`${w} ${m} ${t}`); await b.run('scrollTo(0,0)'); } }
  await b.send('Emulation.clearDeviceMetricsOverride'); log('D1 横にはみ出さない', over.length === 0, over);
});
const outside = b.requests.filter((u) => !/^(https?|wss?):\/\/localhost:5173\/|^(data|blob):/.test(u));
log('E1 外部への通信なし', outside.length === 0, outside); log('E2 画面のエラーなし', b.errors.length === 0, b.errors);
fs.writeFileSync(`${ROOT}/result/${name}-ui.json`, JSON.stringify({ browser: b.version, res }, null, 1));
await b.close();
console.log(`${res.filter((r) => r.ok).length}/${res.length} 合格`);
