import React from 'react';
import { Composition } from 'remotion';
import { parseLoomBundle } from '../parser/loomParser';
import { MainVideo, type MainVideoProps } from './MainVideo';

const DEFAULT_LOOM = `@SRT
0.000 0.600 সকালে
0.600 1.300 উঠতে
1.300 2.100 পারেন
2.100 2.800 না?
@ENDSRT
@LOOM v1 #prj:DEMO
S1 00:00.0-00:03.0 X401 kicker="আজকের বিষয়" title="সকালে *উঠতে* পারেন না?" stamp="সত্যি ঘটনা"
@END`;

const DEFAULT_FPS = 30;
const calcMeta = ({ props }: { props: MainVideoProps }) => {
  const parsed = props.project || parseLoomBundle(props.rawLoom || DEFAULT_LOOM);
  const fps = props.fps === 24 ? 24 : 30;
  const durationInFrames = Math.max(fps, Math.ceil(parsed.durationSec * fps));
  return { durationInFrames, fps };
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Main-9x16"
        component={MainVideo}
        durationInFrames={90}
        fps={DEFAULT_FPS}
        width={1080}
        height={1920}
        defaultProps={{ rawLoom: DEFAULT_LOOM, styleId: 'bizgist-editorial', showCaptions: false, showSubtitles: false }}
        calculateMetadata={calcMeta}
      />
      <Composition
        id="Main-16x9"
        component={MainVideo}
        durationInFrames={90}
        fps={DEFAULT_FPS}
        width={1920}
        height={1080}
        defaultProps={{ rawLoom: DEFAULT_LOOM, styleId: 'poster-collage' }}
        calculateMetadata={calcMeta}
      />
    </>
  );
};
