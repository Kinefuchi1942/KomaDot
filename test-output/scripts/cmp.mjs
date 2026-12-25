import { decode } from './png.mjs'; import { launch, ROOT } from './cdp.mjs';
const [a, c] = ['chrome', 'edge'].map((n) => decode(`${ROOT}/result/${n}-Hero-sheet.png`)); let d = 0; a.data.forEach((v, i) => { if (v !== c.data[i]) d++; }); console.log('Chrome/Edge 出力の違い', d);
const b = await launch('chrome', 9333);
for (const s of [1.25, 1.5, 2]) {
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: s, mobile: false }); await b.goto('http://localhost:5173/'); await b.click('テスト用の立ち絵');
  const m = await b.run(`const c=[...document.querySelectorAll('canvas')].find(c=>c.getAttribute('aria-label')==='変換結果');c.scrollIntoView({block:'nearest'});const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,cw:c.width,ch:c.height,dpr:devicePixelRatio,data:[...c.getContext('2d').getImageData(0,0,c.width,c.height).data]}`);
  const p = decode(await b.shot(`2-6-${s * 100}.png`)), ox = Math.round(m.x * s), oy = Math.round(m.y * s); let best = 0;
  for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) { let same = 0, t = 0; for (let y = 2; y < m.ch - 2; y += 3) for (let x = 2; x < m.cw - 2; x++) { const i = (y * m.cw + x) * 4, j = ((oy + dy + y) * p.width + ox + dx + x) * 4; if (!m.data[i + 3] || oy + dy + y >= p.height || ox + dx + x >= p.width) continue; t++; if ([0, 1, 2].every((k) => Math.abs(m.data[i + k] - p.data[j + k]) < 6)) same++; } best = Math.max(best, same / t); }
  console.log(`拡大率${s * 100}% dpr=${m.dpr} 幅 ${(m.w * s).toFixed(1)}/${m.cw}px 画素一致 ${(best * 100).toFixed(1)}%`);
}
await b.close();
