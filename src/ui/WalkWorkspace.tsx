import { useDeferredValue, useMemo, useState } from 'react';
import type { FlipRange } from '../core/flip';
import { convertWalk, type WalkSettings } from '../core/walk';
import { sampleWalk } from '../samples';
import { messageOf } from './io';
import type { WalkSampleState, WalkSlots } from './walk';
import { WalkCheckPage } from './WalkCheckPage';
import { WalkSamplePage } from './WalkSamplePage';

const INITIAL: WalkSettings = { coarseness: 1, colors: 16, method: 'dominant', center: 'canvas', eyeCoverage: 0.25 };

/** 歩行キャラの2画面。見本を両方で使うため、ここで持つ */
export function WalkWorkspace({ step }: { step: 'sample' | 'check' }) {
  const [images, setImages] = useState<WalkSlots>({});
  const [eyes, setEyes] = useState<WalkSlots>({});
  const [useEyes, setUseEyes] = useState(true);
  const [settings, setSettings] = useState(INITIAL);

  const input = useDeferredValue(
    useMemo(() => ({ images, eyes: useEyes ? eyes : {}, settings }), [images, eyes, useEyes, settings]),
  );
  const sample = useMemo((): WalkSampleState => {
    if (Object.keys(input.images).length === 0) return { input };
    try {
      return { input, result: convertWalk(input.images, input.settings, input.eyes) };
    } catch (e) {
      return { input, error: messageOf(e) };
    }
  }, [input]);

  const onFlipRange = (side: 'front' | 'back', range?: FlipRange) =>
    setSettings((s) => ({ ...s, flipRanges: { ...s.flipRanges, [side]: range } }));

  return (
    <>
      <div hidden={step !== 'sample'}>
        <WalkSamplePage
          sample={sample}
          current={{ images, eyes, settings }}
          useEyes={useEyes}
          onUseEyes={setUseEyes}
          onImage={(key, image) => {
            setImages((s) => ({ ...s, [key]: image }));
            // 元の絵を替えたら、前の絵の目は合わない
            setEyes((s) => ({ ...s, [key]: undefined }));
          }}
          onEyes={(key, image) => setEyes((s) => ({ ...s, [key]: image }))}
          onSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          onFlipRange={onFlipRange}
          onTestImages={() => {
            const test = sampleWalk();
            setImages(test.images);
            setEyes(test.eyes);
          }}
        />
      </div>
      <div hidden={step !== 'check'}><WalkCheckPage sample={sample} flipRanges={settings.flipRanges} onFlipRange={onFlipRange} /></div>
    </>
  );
}
