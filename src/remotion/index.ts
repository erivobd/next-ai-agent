import React from 'react';
import { Composition, registerRoot } from 'remotion';

const DemoComposition: React.FC = () => (
  <div style={{ flex: 1, backgroundColor: '#09090b', color: '#d9f99d', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 72, fontWeight: 700 }}>
    Motion Studio
  </div>
);

const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="MotionStudioDemo"
      component={DemoComposition}
      durationInFrames={150}
      fps={30}
      width={1080}
      height={1920}
    />
  </>
);

registerRoot(RemotionRoot);