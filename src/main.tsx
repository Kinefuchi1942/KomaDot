import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { StillPage } from './ui/StillPage';
import { WalkWorkspace } from './ui/WalkWorkspace';

function App() {
  const [material, setMaterial] = useState<'walk' | 'still'>('walk');
  const [step, setStep] = useState<'sample' | 'check'>('sample');
  const shown = material === 'still' ? 'sample' : step;
  return (
    <>
      <header>
        <h1><img src="./icon.svg" alt="" width="32" height="32" />コマドット</h1>
        <nav aria-label="素材">
          <button type="button" aria-pressed={material === 'walk'} onClick={() => setMaterial('walk')}>歩行キャラ</button>
          <button type="button" aria-pressed={material === 'still'} onClick={() => setMaterial('still')}>立ち絵・スチル</button>
        </nav>
        <p className="promise">生成AIは使っていません。絵はこのブラウザの中だけで処理され、外部に送信されません</p>
      </header>
      <nav className="steps" aria-label="作業">
        <button type="button" aria-pressed={shown === 'sample'} onClick={() => setStep('sample')}>1　見本を見る</button>
        <span>→ CLIP STUDIO PAINTで描く →</span>
        <button type="button" aria-pressed={shown === 'check'} disabled={material === 'still'} onClick={() => setStep('check')}>
          2　自分のドットを確かめる
        </button>
        {material === 'still' && <small>立ち絵・スチルの確認画面は、まだありません</small>}
      </nav>
      {/* 切り替えても読み込んだ絵が消えないよう、すべて残しておく */}
      <div hidden={material !== 'walk'}><WalkWorkspace step={step} /></div>
      <div hidden={material !== 'still'}><StillPage /></div>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
