import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { StillPage } from './ui/StillPage';
import { WalkPage } from './ui/WalkPage';

function App() {
  const [page, setPage] = useState<'still' | 'walk'>('still');
  return (
    <>
      <header>
        <h1><img src="./icon.svg" alt="" width="32" height="32" />コマドット 試作</h1>
        <nav>
          <button type="button" aria-pressed={page === 'still'} onClick={() => setPage('still')}>立ち絵・スチル</button>
          <button type="button" aria-pressed={page === 'walk'} onClick={() => setPage('walk')}>歩行キャラ</button>
        </nav>
        <small>絵はこのブラウザの中だけで処理され、外部に送信されません</small>
      </header>
      {/* 切り替えても読み込んだ絵が消えないよう、両方を残しておく */}
      <div hidden={page !== 'still'}><StillPage /></div>
      <div hidden={page !== 'walk'}><WalkPage /></div>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
