import { spawn } from 'node:child_process';
import fs from 'node:fs';
export const ROOT = 'D:/DotTool/test-output';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EXE = { chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe', edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' };
export async function launch(name, port) {
  const profile = `${ROOT}/profile-${name}`;
  const proc = spawn(EXE[name], [`--remote-debugging-port=${port}`, `--user-data-dir=${profile.replaceAll('/', '\\')}`, '--no-first-run', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion', '--no-default-browser-check', '--window-size=1500,1000', '--window-position=20,20', 'about:blank'], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 60 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && t.url === 'about:blank'); } catch {} }
  if (!target) throw new Error('no target');
  const version = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).Browser;
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map(), requests = [], errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w.no(new Error(JSON.stringify(d.error))) : w.ok(d.result); }
    if (d.method === 'Network.requestWillBeSent') requests.push(d.params.request.url);
    if (d.method === 'Network.webSocketCreated') requests.push(d.params.url);
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  for (const d of ['Page', 'Runtime', 'Network', 'DOM']) await send(`${d}.enable`);
  const downloads = `${ROOT}/downloads/${name}`; fs.mkdirSync(downloads, { recursive: true });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads.replaceAll('/', '\\') });
  const run = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'eval'); return r.result.value;
  };
  const settle = () => run('await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,80))))');
  const point = (find) => run(`const e=${find}; if(!e) return null; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2]`);
  const clickEl = async (find) => {
    const p = await point(find); if (!p) throw new Error('not found ' + find);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p[0], y: p[1], button: 'left', clickCount: 1 });
    await settle();
  };
  const btn = (text, group) => `[...document.querySelectorAll('button')].find(b=>b.offsetParent&&b.textContent.trim()===${JSON.stringify(text)}${group ? `&&b.closest('fieldset')?.querySelector('legend')?.textContent.startsWith(${JSON.stringify(group)})` : ''})`;
  const input = (label) => `[...document.querySelectorAll('input[type=file]')].find(i=>i.getClientRects().length&&i.getAttribute('aria-label')===${JSON.stringify(label)})`;
  return {
    version, requests, errors, downloads, send, run, settle, clickEl,
    click: (t, g) => clickEl(btn(t, g)),
    pick: async (label, file) => {
      const o = await send('Runtime.evaluate', { expression: input(label) }); if (!o.result.objectId) throw new Error('no input ' + label);
      await send('DOM.setFileInputFiles', { files: [file.replaceAll('/', '\\')], objectId: o.result.objectId }); await sleep(250); await settle();
    },
    drop: async (label, file) => {
      const p = await point(`${input(label)}.closest('label')`), data = { items: [], files: [file.replaceAll('/', '\\')], dragOperationsMask: 1 };
      for (const type of ['dragEnter', 'dragOver', 'drop']) await send('Input.dispatchDragEvent', { type, x: p[0], y: p[1], data });
      await sleep(400); await settle();
    },
    goto: async (url) => { await send('Page.navigate', { url }); await sleep(1500); },
    shot: async (file, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const b = Buffer.from(r.data, 'base64'); if (file) fs.writeFileSync(`${ROOT}/result/${file}`, b); return b; },
    close: async () => { await send('Browser.close').catch(() => {}); proc.kill(); },
  };
}
