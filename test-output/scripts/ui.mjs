import fs from 'node:fs';
import { launch, ROOT, sleep } from './cdp.mjs';
import { decode } from './png.mjs';
const name = process.argv[2] ?? 'chrome', b = await launch(name, name === 'edge' ? 9334 : 9333), I = `${ROOT}/input/`;
const res = [], log = (id, ok, note) => { res.push({ id, ok, note }); console.log(ok === null ? '記録' : ok ? '合格' : '不合格', id, typeof note === 'string' ? note : JSON.stringify(note)); };
const guard = async (id, f) => { try { await f(); } catch (e) { log(id, false, '実行エラー ' + e.message); } };
const KEYS = ['frontStand', 'frontStep', 'backStand', 'backStep', 'sideStand', 'sideStep1', 'sideStep2'];
const L = { frontStand: '正面・立ち', frontStep: '正面・一歩', backStand: '背面・立ち', backStep: '背面・一歩', sideStand: '左向き・立ち', sideStep1: '左向き・一歩1', sideStep2: '左向き・一歩2' };
const EYE = '目だけのレイヤー（任意・元絵と同じ大きさ）';
const HELP = `window.vis=(s)=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length);
window.cv=(l)=>vis('canvas').find(c=>c.getAttribute('aria-label')===l);
window.px=(c)=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=2166136261;for(const v of d){h=Math.imul(h^v,16777619)}return c.width+'x'+c.height+':'+(h>>>0)};
window.alertText=()=>vis('[role=alert]').map(e=>e.textContent).join('/');
window.st=await import('/src/core/still.ts');window.wk=await import('/src/core/walk.ts');window.io=await import('/src/ui/io.ts');`;
const open = async () => { await b.goto('http://localhost:5173/'); await b.run(HELP); };
const caption = () => b.run(`return vis('figcaption').at(-1)?.textContent`);
const alertText = () => b.run('return alertText()');
const loadWalk = async (dir, eyes) => { for (const k of KEYS) { await b.pick(L[k], `${I}${dir}/${k}.png`); if (eyes && !k.startsWith('back')) await b.pick(`目（${L[k]}）`, `${I}walk/${k}-eyes.png`); } };
const save = async (typed) => {
  if (typed !== undefined) { await b.run(`const i=vis('form input')[0];i.focus();i.select()`); if (typed) await b.send('Input.insertText', { text: typed }); else for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }); await b.settle(); }
  const t0 = Date.now() - 5; await b.clickEl(`vis('.primary')[0]`);
  for (let i = 0; i < 40; i++) { await sleep(150); const f = fs.readdirSync(b.downloads).find((x) => !/crdownload|\.tmp$/.test(x) && fs.statSync(`${b.downloads}/${x}`).mtimeMs >= t0); if (f) { await sleep(100); return f; } } return null;
};
await open(); { await b.click('歩行キャラ'); log('3-5 初期設定', await b.run(`return vis('button[aria-pressed=true]').some(x=>x.textContent==='キャンバスの中央')`), '初期設定はキャンバスの中央'); await b.click('立ち絵・スチル'); } console.log(b.version, 'devicePixelRatio', await b.run('return devicePixelRatio'));

// 期待値を、同じPNGと設定から変換関数で直接求めて画面と比べる
const expectStill = (img, eyes, s) => b.run(`const f=async n=>io.readPng(new File([await (await fetch('/test-output/input/'+n)).blob()],n,{type:'image/png'}));
  const r=st.convertStill(await f(${JSON.stringify(img)}),${JSON.stringify(s)},${eyes ? `await f(${JSON.stringify(eyes)})` : 'undefined'}); return px(io.toCanvas(r.image));`);
const shown = () => b.run(`return px(cv('変換結果'))`);
const S0 = { kind: 'portrait', coarseness: 3, colors: 32, method: 'dominant', dither: false, eyeCoverage: 0.25 };

await guard('2-1', async () => { await b.pick('元絵', I + 'portrait.png'); await b.shot(`${name}-2-1.png`); log('2-1', (await shown()) === (await expectStill('portrait.png', null, S0)), await caption()); });
await guard('4-1 立ち絵', async () => { await b.pick(EYE, I + 'portrait-eyes.png'); log('4-1 立ち絵', (await shown()) === (await expectStill('portrait.png', 'portrait-eyes.png', S0)), '目レイヤーありの結果が計算と一致'); });
if (name === 'chrome') {
  await guard('4-4', async () => { await b.pick('元絵', I + 'soft.png'); const slot = await b.run(`return vis('.slot.small img').length`); log('4-4', slot === 0 && (await shown()) === (await expectStill('soft.png', null, S0)), `差し替え後の目レイヤー ${slot}件`); });
  await guard('2-2', async () => { await b.drop('元絵', I + 'portrait.png'); log('2-2', (await shown()) === (await expectStill('portrait.png', null, S0)), 'ドロップでも2-1と同じ結果（ブラウザへのドロップ操作を再現）'); });
  await guard('2-4', async () => {
    let s = { ...S0 }; const bad = []; let n = 0;
    const step = async (t, g, p) => { await b.click(t, g); s = { ...s, ...p }; n++; const on = await b.run(`return vis('button[aria-pressed=true]').map(x=>x.textContent).includes(${JSON.stringify(t)})`); if (!on || (await shown()) !== (await expectStill('portrait.png', null, s))) bad.push(t); };
    for (const c of [2, 4, 3]) await step(`${c}倍`, '粗さ', { coarseness: c });
    for (const c of [8, 16, 24, 48, 64, 96, 128, 32]) await step(String(c), '色数', { colors: c });
    await step('平均色', '縮小方法', { method: 'average' }); await step('最も多い色', '縮小方法', { method: 'dominant' });
    for (const d of [true, false]) { await b.clickEl(`vis('label.check input')[0]`); s.dither = d; n++; if ((await shown()) !== (await expectStill('portrait.png', null, s))) bad.push('ディザ' + d); }
    await step('スチル（816×624）', '種類', { kind: 'still', colors: 64 }); await step('立ち絵（透過）', '種類', { kind: 'portrait', colors: 32 });
    log('2-4', bad.length === 0, `${n}操作 不一致: ${bad.join('、') || 'なし'}`);
  });
  await guard('2-5', async () => {
    await b.click('スチル（816×624）', '種類'); await b.pick('元絵', I + 'still.png'); await b.click('重ねる', '見比べ方');
    const r = await b.run(`return ['元絵','変換結果'].map(l=>{const r=cv(l).getBoundingClientRect();return [r.x,r.y,r.width,r.height]})`);
    const clip = []; for (const [key, v] of [['Home', 0], ['End', 100]]) { await b.run(`vis('.overlay input')[0].focus()`); for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: key === 'Home' ? 36 : 35 }); await b.settle(); clip.push(await b.run(`return vis('.overlay .checker>div').map(e=>e.style.clipPath)`)); await b.shot(`2-5-${v}.png`); }
    log('2-5', JSON.stringify(r[0]) === JSON.stringify(r[1]), { 位置: r, clip });
  });
  await guard('2-6', async () => {
    await b.click('並べる', '見比べ方'); await b.click('立ち絵（透過）', '種類'); await b.pick('元絵', I + 'portrait.png');
    const m = await b.run(`const c=cv('変換結果');c.scrollIntoView({block:'nearest'});const r=c.getBoundingClientRect();const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return {x:r.x,y:r.y,w:r.width,h:r.height,cw:c.width,ch:c.height,dpr:devicePixelRatio,data:[...d]}`);
    const s = decode(await b.shot('2-6.png')), ox = Math.round(m.x * m.dpr), oy = Math.round(m.y * m.dpr); let tot = 0, best = 0;
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) { let same = 0; tot = 0; for (let y = 2; y < m.ch - 2; y += 3) for (let x = 2; x < m.cw - 2; x++) { const i = (y * m.cw + x) * 4, j = ((oy + dy + y) * s.width + ox + dx + x) * 4; if (!m.data[i + 3] || oy + dy + y >= s.height) continue; tot++; if ([0, 1, 2].every((k) => Math.abs(m.data[i + k] - s.data[j + k]) < 6)) same++; } best = Math.max(best, same / tot); }
    log('2-6', Math.abs(m.w * m.dpr - m.cw) < 0.5 && best > 0.99, `拡大率${m.dpr * 100}% 画面上 ${(m.w * m.dpr).toFixed(1)}px / 画像 ${m.cw}px、画面と画像の画素一致 ${(best * 100).toFixed(1)}%`);
  });
  await guard('5-1', async () => {
    const t0 = Date.now(); await b.pick('元絵', I + 'large.png'); const load = Date.now() - t0;
    const times = {}; for (const [t, g] of [['4倍', '粗さ'], ['16', '色数'], ['平均色', '縮小方法'], ['2倍', '粗さ'], ['128', '色数']]) {
      times[t] = await b.run(`const c0=px(cv('変換結果'));const e=[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&b.textContent.trim()===${JSON.stringify(t)}&&b.closest('fieldset')?.textContent.startsWith(${JSON.stringify(g)}));const t=performance.now();e.click();for(;;){await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));if(px(cv('変換結果'))!==c0||performance.now()-t>20000)return Math.round(performance.now()-t)}`);
    }
    log('5-1', Math.max(...Object.values(times)) <= 3000, `読み込み ${load}ms、設定変更ごとの待ち時間 ${JSON.stringify(times)}ms、${await caption()}`);
    await open();
  });
  await guard('5-4', async () => {
    const h = {}; for (const f of ['flat', 'flat-indexed', 'flat-16bit']) { await b.pick('元絵', `${I}${f}.png`); h[f] = await shown(); }
    await b.pick('元絵', I + 'soft.png'); const a = await b.run(`const c=cv('変換結果'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return [...new Set(d.filter((_,i)=>i%4===3))]`);
    log('5-4', h.flat === h['flat-indexed'] && h.flat === h['flat-16bit'] && a.every((v) => v === 0 || v === 255), { h, 半透明の絵の不透明度: a });
  });
  await guard('5-5', async () => {
    const m = {}; await b.pick('元絵', I + 'portrait.png'); const ok = await shown();
    for (const f of ['still-jpeg.jpg', 'broken.png', 'empty.png']) { await b.pick('元絵', I + f); m[f] = await alertText(); }
    await b.shot('5-5.png'); await b.pick('元絵', I + 'portrait.png'); log('5-5', Object.values(m).every((x) => /[ぁ-ん]/.test(x)) && !(await alertText()) && (await shown()) === ok, m);
  });
  await guard('5-6 目', async () => { await b.pick(EYE, I + 'flat.png'); const t = await alertText(); await b.pick('元絵', I + 'portrait.png'); log('5-6 目レイヤー', /大きさ/.test(t) && !(await alertText()), t); });
  await guard('5-7', async () => { await b.click('スチル（816×624）', '種類'); await b.pick('元絵', I + 'still-small.png'); log('5-7 小さいスチル', !(await alertText()), `${await caption()} 注意: ${await b.run(`return vis('.note').map(x=>x.textContent).join()`)}`); });
}
// 歩行キャラ
await b.click('歩行キャラ');
await guard('3-1', async () => {
  const seen = []; for (const k of KEYS) { await b.pick(L[k], `${I}walk/${k}.png`); seen.push(await b.run(`return vis('.empty').map(e=>e.textContent.split('枚')[0]).join()||'完成'`)); }
  log('3-1', seen.join() === 'あと6,あと5,あと4,あと3,あと2,あと1,完成' && !(await alertText()), seen.join('→'));
  await b.run(`window.off=px(cv('出力シート'));window.offA=cv('出力シート').getContext('2d').getImageData(0,0,144,192).data`);
  for (const k of KEYS) if (!k.startsWith('back')) await b.pick(`目（${L[k]}）`, `${I}walk/${k}-eyes.png`);
});
const expectWalk = `const f=async n=>io.readPng(new File([await (await fetch('/test-output/input/walk/'+n+'.png')).blob()],n,{type:'image/png'}));const im={},ey={};for(const k of wk.WALK_KEYS){im[k]=await f(k);if(!k.startsWith('back'))ey[k]=await f(k+'-eyes')}const R=wk.convertWalk(im,{coarseness:1,colors:16,method:'dominant',center:'canvas',eyeCoverage:.25},ey);`;
let saved;
await guard('3-3', async () => {
  const f = await save('Hero'); saved = decode(`${b.downloads}/${f}`); fs.copyFileSync(`${b.downloads}/${f}`, `${ROOT}/result/${name}-Hero-sheet.png`);
  const c = await b.run(`return [...cv('出力シート').getContext('2d').getImageData(0,0,144,192).data]`); let diff = 0; for (let i = 0; i < c.length; i++) if (c[i] !== saved.data[i]) diff++;
  log('3-3', f === '$Hero.png' && saved.width === 144 && saved.height === 192 && diff === 0, `${f} ${saved.width}×${saved.height} 画面との違い ${diff}`);
});
await guard('3-4', async () => {
  const cells = await b.run(expectWalk + `return R.cells.flat().map(c=>[...c.data])`); const cw = saved.width / 3, ch = saved.height / 4; let diff = 0;
  cells.forEach((c, n) => { for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) for (let k = 0; k < 4; k++) if (c[(y * cw + x) * 4 + k] !== saved.data[((Math.floor(n / 3) * ch + y) * saved.width + (n % 3) * cw + x) * 4 + k]) diff++; });
  log('3-4', diff === 0, `保存ファイルを${cw}×${ch}で12分割し、下・左・右・上の各コマと比較。違い ${diff}`);
});
if (name === 'chrome') {
  await guard('3-2', async () => {
    await b.shot('3-2.png');
    const r = await b.run(expectWalk + `const ids=R.cells.map(r=>r.map(c=>px(io.toCanvas(c))));const n=['下','左','右','上'];const ev=[];let last='';const t0=performance.now();while(performance.now()-t0<3200){const k=n.map((d,i)=>ids[i].indexOf(px(cv(d+'向きの歩行')))).join('');if(k!==last){ev.push([k,Math.round(performance.now()-t0)]);last=k}await new Promise(r=>setTimeout(r,8))}return ev;`);
    const seq = r.map((x) => x[0]).slice(1, -1), gaps = r.slice(2).map((x, i) => x[1] - r[i + 1][1]);
    const ok = seq.every((k, i) => new Set(k).size === 1 && (i === 0 || (k[0] === '1') !== (seq[i - 1][0] === '1')) && (i < 2 || k[0] === '1' || k !== seq[i - 2]));
    log('3-2', ok, `列の順 ${seq.map((k) => +k[0] + 1).join('→')}、間隔 ${Math.min(...gaps)}〜${Math.max(...gaps)}ms、4方向が同じ拍`);
  });
  await guard('3-6', async () => { const o = {}; for (const t of ['勇者アリス', '', 'a/b:c*?"<>|d', '$$Hero2.png']) o[t || '(空欄)'] = await save(t); log('3-6', Object.values(o).every((f) => f && /^\$[^$].*\.png$/.test(f)), o); });
  await guard('4-1', async () => {
    await b.shot('4-1-on.png');
    const r = await b.run(`const g=()=>cv('出力シート').getContext('2d').getImageData(0,0,144,192).data;const on=g();let shape=0,col=0,box=[48,48,0,0];for(let y=0;y<48;y++)for(let x=48;x<96;x++){const i=(y*144+x)*4;if(on[i+3]!==offA[i+3])shape++;if([0,1,2].some(k=>on[i+k]!==offA[i+k])){col++;}}let big=0;for(let y=0;y<48;y++)for(let x=48;x<96;x++){const i=(y*144+x)*4;if(Math.max(...[0,1,2].map(k=>Math.abs(on[i+k]-offA[i+k])))>40){big++;box=[Math.min(box[0],x-48),Math.min(box[1],y),Math.max(box[2],x-48),Math.max(box[3],y)]}}return {形の違い:shape,色が変わったドット:col,大きく変わったドット:big,その範囲:box}`);
    await b.clickEl(`vis('label.check input').at(-1)`); const back = await b.run(`return px(cv('出力シート'))===off`); await b.shot('4-1-off.png'); await b.clickEl(`vis('label.check input').at(-1)`);
    log('4-1 歩行', r.形の違い === 0 && back && r.大きく変わったドット > 0, { ...r, オフで元に戻る: back });
  });
  await guard('4-3', async () => {
    const u = await b.run(expectWalk + `const cs=[null,.15,.25,.35,.45],z=6,W=150;const c=document.createElement('canvas');c.width=W*2*5+20;c.height=2*(48*z/2+190)+20;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.imageSmoothingEnabled=false;x.fillStyle='#222';x.font='18px sans-serif';[1,2].forEach((q,row)=>cs.forEach((v,i)=>{const r=wk.convertWalk(im,{coarseness:q,colors:16,method:'dominant',center:'canvas',eyeCoverage:v??.25},v?ey:{});const Y=10+row*(c.height/2),X=10+i*W*2;x.fillStyle='#222';x.fillText((q===1?'等倍 ':'2倍 ')+(v?'目 '+v*100+'%':'目レイヤーなし'),X+8,Y+20);x.fillStyle='#6f9a5b';x.fillRect(X,Y+30,W*2-10,290);x.drawImage(io.toCanvas(r.cells[0][1]),X+1,Y+32,288,288)}));return c.toDataURL()`);
    fs.writeFileSync(`${ROOT}/result/4-3-eye-comparison.png`, Buffer.from(u.split(',')[1], 'base64')); log('4-3', true, 'result/4-3-eye-comparison.png');
  });
  await guard('6-3', async () => { await b.click('2倍（24×24）', '粗さ'); const a = await b.run(`return px(cv('出力シート'))`); await b.click('立ち絵・スチル'); const s = await b.run(`return !!cv('変換結果')`); await b.click('歩行キャラ'); log('6-3', s && a === (await b.run(`return px(cv('出力シート'))`)), '画像と設定が残る'); await b.click('等倍（48×48）', '粗さ'); });
  await guard('6-4', async () => {
    const o = {}; for (const w of [1280, 800]) for (const page of ['立ち絵・スチル', '歩行キャラ']) { await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: 800, deviceScaleFactor: 1, mobile: false }); await b.settle(); await b.click(page); await b.run('scrollTo(0,0)'); await b.settle(); o[`${w} ${page}`] = await b.run(`return {横はみ出し:document.documentElement.scrollWidth-innerWidth,隠れたボタン:vis('button').filter(e=>{const r=e.getBoundingClientRect();return r.left<0||r.right>innerWidth}).map(e=>e.textContent)}`); await b.shot(`6-4-${w}-${page === '歩行キャラ' ? 'walk' : 'still'}.png`); }
    await b.send('Emulation.clearDeviceMetricsOverride'); await b.settle(); log('6-4', Object.values(o).every((v) => v.横はみ出し <= 0 && !v.隠れたボタン.length), o);
  });
  await guard('5-2', async () => { await loadWalk('white'); await b.shot('5-2-fixed.png'); const t = await b.run(`return vis('[role=status]').map(e=>e.textContent).join('/')`); await loadWalk('walk'); const gone = await b.run(`return vis('[role=status]').length`); log('5-2', /塗りつぶされ/.test(t) && gone === 0, `白い背景での警告: ${t} / 透過の絵に替えた後の警告 ${gone}件`); await b.click('立ち絵・スチル'); await b.click('立ち絵（透過）', '種類'); await b.pick('元絵', I + 'white/frontStand.png'); const p1 = await b.run(`return vis('[role=status]').length`); await b.click('スチル（816×624）', '種類'); const p2 = await b.run(`return vis('[role=status]').length`); await b.pick('元絵', I + 'portrait.png'); await b.click('立ち絵（透過）', '種類'); const p3 = await b.run(`return vis('[role=status]').length`); log('5-2 立ち絵', p1 === 1 && p2 === 0 && p3 === 0, `白背景の立ち絵 ${p1}件、スチル ${p2}件、透過の立ち絵 ${p3}件`); await b.click('歩行キャラ'); });
  const height = () => b.run(`const d=cv('出力シート').getContext('2d').getImageData(48,0,48,48).data;let a=48,z=-1;for(let y=0;y<48;y++)for(let x=16;x<32;x++)if(d[(y*48+x)*4+3]){a=Math.min(a,y);z=y}return z-a+1`);
  await guard('5-3', async () => { const h = () => b.run(`return px(cv('出力シート'))`), o = {}; for (const t of ['キャンバスの中央', '立ちポーズの中央']) { await b.click(t, '左右の中心'); await loadWalk('walk'); const h0 = await h(); await loadWalk('speck'); o[t] = h0 === (await h()); } await b.shot('5-3-fixed.png'); await b.click('キャンバスの中央', '左右の中心'); log('5-3', Object.values(o).every(Boolean), { 消し残しがない絵と出力が同じ: o }); });
  await guard('5-6', async () => { await b.pick(L.backStep, I + 'flat.png'); const t = await alertText(); await b.pick(L.backStep, I + 'walk/backStep.png'); log('5-6 7枚', /そろえて/.test(t) && !(await alertText()), t); });
  await guard('5-7b', async () => { await loadWalk('small'); log('5-7 小さい歩行絵', !(await alertText()) && !!(await b.run(`return !!cv('出力シート')`)), '40×40でも変換できる'); });
}
const ext = b.requests.filter((u) => !/^(data:|blob:|https?:\/\/localhost:5173|wss?:\/\/localhost:5173|about:)/.test(u));
log('6-1', ext.length === 0, `通信 ${b.requests.length}件、うち外部 ${ext.length}件 ${ext.slice(0, 5)}`);
log('コンソールエラー', b.errors.length === 0, b.errors.slice(0, 5));
fs.writeFileSync(`${ROOT}/result/${name}.json`, JSON.stringify({ version: b.version, res }, null, 1)); await b.close();
