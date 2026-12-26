import { useDeferredValue, useMemo, useState } from 'react';
import type { RgbaImage } from '../core/image';
import { convertStill, FULL_RANGE, SCREEN_HEIGHT, SCREEN_WIDTH, type StillResult, type StillSettings } from '../core/still';
import { messageOf } from './io';
import { StillCheckPage } from './StillCheckPage';
import { StillPage } from './StillPage';

const INITIAL: StillSettings = {
  kind: 'portrait',
  coarseness: 3,
  colors: 32,
  method: 'dominant',
  dither: false,
  eyeCoverage: 0.25,
  width: SCREEN_WIDTH,
  height: SCREEN_HEIGHT,
  range: FULL_RANGE,
};

/** 見本と、それを作った入力。変換が追いつくまでは、画面の設定より古いことがある */
export interface StillSampleState {
  input: { image?: RgbaImage; eyes?: RgbaImage; settings: StillSettings };
  result?: StillResult;
  error?: string;
}

/** 立ち絵・スチルの2画面。見本を両方で使うため、ここで持つ */
export function StillWorkspace({ step }: { step: 'sample' | 'check' }) {
  const [image, setImage] = useState<RgbaImage>();
  const [eyes, setEyes] = useState<RgbaImage>();
  const [useEyes, setUseEyes] = useState(true);
  const [settings, setSettings] = useState(INITIAL);

  const input = useDeferredValue(
    useMemo(() => ({ image, eyes: useEyes ? eyes : undefined, settings }), [image, eyes, useEyes, settings]),
  );
  const sample = useMemo((): StillSampleState => {
    if (!input.image) return { input };
    try {
      return { input, result: convertStill(input.image, input.settings, input.eyes) };
    } catch (e) {
      return { input, error: messageOf(e) };
    }
  }, [input]);

  return (
    <>
      <div hidden={step !== 'sample'}>
        <StillPage
          sample={sample}
          current={{ image, eyes, settings }}
          useEyes={useEyes}
          onUseEyes={setUseEyes}
          onImage={setImage}
          onEyes={setEyes}
          onSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
        />
      </div>
      <div hidden={step !== 'check'}><StillCheckPage sample={sample} settings={settings} /></div>
    </>
  );
}
