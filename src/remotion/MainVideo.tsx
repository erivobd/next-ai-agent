import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, useVideoConfig } from 'remotion';
import { parseLoomBundle } from '../parser/loomParser';
import type { ParsedLoomProject } from '../parser/types';
import { Captions } from './Captions';
import { getStyleById } from './styles/registry';

export interface MainVideoProps {
  project?: ParsedLoomProject;
  rawLoom?: string;
  styleId?: string;
  audioSrc?: string;
}

export const MainVideo: React.FC<MainVideoProps> = ({
  project: directProject,
  rawLoom,
  styleId = 'poster-collage',
  audioSrc,
}) => {
  const { fps } = useVideoConfig();

  const project = useMemo(() => {
    if (directProject) return directProject;
    if (rawLoom) return parseLoomBundle(rawLoom);
    return {
      projectId: 'EMPTY',
      words: [],
      scenes: [],
      needs: [],
      durationSec: 5,
      errors: [],
    };
  }, [directProject, rawLoom]);

  const style = getStyleById(styleId);
  const SceneComp = style.SceneRenderer;

  const resolvedAudio = useMemo(() => {
    if (!audioSrc) return undefined;
    if (
      audioSrc.startsWith('blob:') ||
      audioSrc.startsWith('http://') ||
      audioSrc.startsWith('https://') ||
      audioSrc.startsWith('data:')
    ) {
      return audioSrc;
    }
    return staticFile(audioSrc);
  }, [audioSrc]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#111111' }}>
      {resolvedAudio && <Audio src={resolvedAudio} />}

      {project.scenes.map((scene) => {
        const from = Math.max(0, Math.round(scene.startSec * fps));
        const end = Math.max(from + 1, Math.round(scene.endSec * fps));
        const durationInFrames = Math.max(1, end - from);
        const active =
          scene.useAlt && scene.alt
            ? { templateId: scene.alt.templateId, params: scene.alt.params }
            : { templateId: scene.templateId, params: scene.params };

        return (
          <Sequence key={scene.id} from={from} durationInFrames={durationInFrames}>
            <SceneComp templateId={active.templateId} params={active.params} />
          </Sequence>
        );
      })}

      <Captions words={project.words} />
    </AbsoluteFill>
  );
};
