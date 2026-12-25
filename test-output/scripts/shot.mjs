import { launch } from './cdp.mjs';
const b = await launch('chrome', 9333);
for (const [w, n] of [[1000, 'pc'], [390, 'phone']]) {
  await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 500 });
  await b.goto('file:///D:/KomaDot/' + encodeURIComponent('サンプルイラストのお願い_ゴリラ先輩版.html'));
  const h = await b.run('return document.documentElement.scrollHeight'); console.log(n, h, 'はみ出し', await b.run('return document.documentElement.scrollWidth-innerWidth'));
  await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 }); await b.settle(); await b.shot(`request-${n}.png`);
}
await b.close();
