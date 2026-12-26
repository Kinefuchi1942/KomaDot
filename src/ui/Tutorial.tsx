import { useEffect, useRef } from 'react';

export type Material = 'walk' | 'still';

interface TutorialStep {
  title: string;
  text: string;
  /** この説明のときに開く画面 */
  page: 'sample' | 'check';
  /** 枠で示す場所。画面側の data-tour と対応する */
  target?: string;
}

export const TUTORIALS: Record<Material, readonly TutorialStep[]> = {
  walk: [
    {
      page: 'sample',
      title: 'コマドットでできること',
      text: '自分のラフを、歩くドット絵の見本に変えます。見本を元にドットを描くのは自分です。描いたドットは、ここで歩かせて確かめ、ツクール用のシートにできます。',
    },
    {
      page: 'sample',
      target: 'walk-source',
      title: '元の絵を入れる',
      text: '背景が透明なPNGを、枠に入れます。ラフで構いません。まずは正面の「立ち」と「一歩」の2枚で歩きます。絵がまだなければ「テスト用の絵を読み込む」で試せます。',
    },
    {
      page: 'sample',
      target: 'walk-view',
      title: '見本の動きを見る',
      text: 'ここに見本が出て、歩きます。コマ送りで1枚ずつ見たり、元の絵と比べたりできます。印象を変えたいときは、左の「粗さ」と「色数」を選び直してください。',
    },
    {
      page: 'sample',
      target: 'walk-save',
      title: '下敷きとパレットを保存する',
      text: '見本ができると、ここに保存ボタンが出ます。「シートの下敷きを保存」と「パレットを保存」を押してください。動きはGIFでも保存できます。',
    },
    {
      page: 'sample',
      target: 'draw',
      title: 'CLIP STUDIO PAINTで描く',
      text: '下敷きと同じ大きさのキャンバスを作り、下敷きを別レイヤーに置いて、自分のドットを描きます。描けたら下敷きを隠し、大きさを変えずに、背景が透明なPNGで書き出します。',
    },
    {
      page: 'check',
      target: 'check-load',
      title: '自分のドットを読み込む',
      text: '書き出したPNGを、ここに入れます。シート1枚でも、コマごとでも、描き途中でも使えます。読み込んだドットの色や形は変えません。',
    },
    {
      page: 'check',
      target: 'check-result',
      title: '歩かせて、シートを保存する',
      text: '読み込むと、ここで歩きます。規格チェックで気になる所があれば、描き直して読み込み直します。よければ「ツクール用シートを保存」を押し、ツクールの img/characters に置いて完成です。',
    },
  ],
  still: [
    {
      page: 'sample',
      target: 'still-source',
      title: '元の絵を入れる',
      text: 'PNGを枠に入れ、下の「種類」で立ち絵かスチルを選びます。立ち絵は、背景を透明にしておいてください。絵がまだなければ、左下のテスト用の絵で試せます。',
    },
    {
      page: 'sample',
      target: 'still-view',
      title: '見本を見比べる',
      text: 'ここに元の絵と見本が並びます。左の「粗さ」と「色数」で印象が変わります。スチルでは、ドットにする範囲も枠で選べます。',
    },
    {
      page: 'sample',
      target: 'still-save',
      title: '下敷きとパレットを保存する',
      text: '見本ができると、ここに保存ボタンが出ます。「下敷きを保存」と「パレットを保存」を押してください。',
    },
    {
      page: 'sample',
      target: 'draw',
      title: 'CLIP STUDIO PAINTで描く',
      text: '下敷きと同じ大きさのキャンバスを作り、下敷きを別レイヤーに置いて、自分のドットを描きます。描けたら下敷きを隠し、大きさを変えずにPNGで書き出します。立ち絵は、背景を透明にしておいてください。',
    },
    {
      page: 'check',
      target: 'still-check-load',
      title: '自分のドットを読み込む',
      text: '書き出したPNGを、ここに入れます。描き途中でも使えます。真ん中にゲーム画面が出て、メッセージ枠に隠れる部分や、立つ位置を確かめられます。見本と比べることもできます。',
    },
    {
      page: 'check',
      target: 'still-check-result',
      title: '確かめて、絵を保存する',
      text: '読み込むと、ここに規格チェックが出ます。気になる所があれば、描き直して読み込み直します。よければ「ツクール用の絵を保存」を押し、ツクールの img/pictures に置いて完成です。',
    },
  ],
};

interface Props {
  material: Material;
  index: number;
  onMove: (index: number) => void;
  onClose: () => void;
}

/** 使い方の案内。出している間も、画面はそのまま操作できる */
export function Tutorial({ material, index, onMove, onClose }: Props) {
  const steps = TUTORIALS[material];
  const { title, text, target } = steps[index];
  const last = index === steps.length - 1;
  const next = useRef<HTMLButtonElement>(null);

  useEffect(() => next.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const element = target && document.querySelector(`[data-tour="${target}"]`);
    if (!element) return;
    const { top } = element.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight / 2) element.scrollIntoView({ block: 'start' });
  }, [target]);

  return (
    <>
      {target && <style>{`[data-tour="${target}"] { outline: 3px solid #d1005d; outline-offset: 4px; } :is(section, aside)[data-tour] { outline-offset: -3px !important; }`}</style>}
      <div className="tutorial" role="dialog" aria-labelledby="tutorial-title"
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <div aria-live="polite">
          <small>使い方　{index + 1} / {steps.length}</small>
          <h2 id="tutorial-title">{title}</h2>
          <p>{text}</p>
        </div>
        <div className="choices">
          <button type="button" onClick={onClose}>閉じる</button>
          <button type="button" disabled={index === 0} onClick={() => onMove(index - 1)}>戻る</button>
          <button type="button" className="primary" ref={next} onClick={() => (last ? onClose() : onMove(index + 1))}>
            {last ? '終わる' : '次へ'}
          </button>
        </div>
      </div>
    </>
  );
}
