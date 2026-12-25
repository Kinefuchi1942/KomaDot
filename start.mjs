// start.cmd から呼ばれる。コマドットを起動し、すでに起動中ならその画面を開く。
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const vite = fileURLToPath(new URL('./node_modules/vite/bin/vite.js', import.meta.url));
const child = spawn(process.execPath, [vite, '--open'], { stdio: ['inherit', 'inherit', 'pipe'] });

let errors = '';
child.stderr.on('data', (chunk) => (errors += chunk));
child.on('exit', (code) => {
  const running = errors.match(/another Vite dev process[^\n]*? at (http:\/\/localhost:\d+\/)/);
  if (running) {
    const url = running[1];
    console.log(`\nコマドットは、すでに起動しています。\n起動中の画面をブラウザで開きます： ${url}`);
    console.log('このウィンドウは閉じて構いません。先に開いたウィンドウは、使い終わるまで閉じないでください。\n');
    spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' });
  } else if (code) {
    console.error(`\n起動できませんでした。次の内容を開発担当に伝えてください。\n\n${errors}`);
  }
});
