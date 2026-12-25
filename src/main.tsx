import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { StillPage } from './ui/StillPage';
import { Tutorial, TUTORIALS, type Material } from './ui/Tutorial';
import { WalkWorkspace } from './ui/WalkWorkspace';

const SEEN_KEY = 'komadot.tutorialSeen';

/** 保存が禁止されたブラウザでも画面は使えるようにする。その場合、案内は自動では出さない */
function isFirstVisit(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === null;
  } catch {
    return false;
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // 覚えられなくても支障はない
  }
}

function App() {
  const [material, setMaterial] = useState<Material>('walk');
  const [step, setStep] = useState<'sample' | 'check'>('sample');
  const [tutorial, setTutorial] = useState<{ material: Material; index: number } | null>(
    () => (isFirstVisit() ? { material: 'walk', index: 0 } : null),
  );
  const help = useRef<HTMLButtonElement>(null);
  const openTutorial = (kind: Material, index: number) => {
    setMaterial(kind);
    setStep(TUTORIALS[kind][index].page);
    setTutorial({ material: kind, index });
  };
  const closeTutorial = () => {
    markSeen();
    setTutorial(null);
    help.current?.focus();
  };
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
        <button type="button" ref={help} onClick={() => openTutorial(material, 0)}>使い方</button>
      </header>
      <nav className="steps" aria-label="作業">
        <button type="button" aria-pressed={shown === 'sample'} onClick={() => setStep('sample')}>1　見本を見る</button>
        <span data-tour="draw">→ CLIP STUDIO PAINTで描く →</span>
        <button type="button" aria-pressed={shown === 'check'} disabled={material === 'still'} onClick={() => setStep('check')}>
          2　自分のドットを確かめる
        </button>
        {material === 'still' && <small>立ち絵・スチルの確認画面は、まだありません</small>}
      </nav>
      {/* 切り替えても読み込んだ絵が消えないよう、すべて残しておく */}
      <div hidden={material !== 'walk'}><WalkWorkspace step={step} /></div>
      <div hidden={material !== 'still'}><StillPage /></div>
      {tutorial && (
        <Tutorial key={tutorial.material} {...tutorial} onMove={(index) => openTutorial(tutorial.material, index)} onClose={closeTutorial} />
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
