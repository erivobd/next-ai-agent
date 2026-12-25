import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion';
import { parseLoomBundle } from '../parser/loomParser';
import type { ParsedLoomProject } from '../parser/types';
import { Captions } from './Captions';
import { getStyleById } from './styles/registry';

const ALLOWED_SFX = new Set(['whoosh', 'pop', 'click', 'ding', 'impact']);

export interface MainVideoProps {
  project?: ParsedLoomProject;
  rawLoom?: string;
  styleId?: string;
  audioSrc?: string;
  enableSfx?: boolean;
  bgmSrc?: string;
  mediaManifest?: Record<string, { type: 'video' | 'image'; file: string }>;
  showCaptions?: boolean;
}

export const MainVideo: React.FC<MainVideoProps> = ({
  project: directProject,
  rawLoom,
  styleId = 'bizgist-editorial',
  audioSrc,
  enableSfx = false,
  bgmSrc,
  mediaManifest = {},
  showCaptions = true,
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
    <AbsoluteFill
      style={{
        backgroundColor: '#111111',
        fontFamily: '"Hind Siliguri", "Noto Sans Bengali", sans-serif',
      }}
    >
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@500;600;700&family=Noto+Sans+Bengali:wght@500;700;900&display=swap');`}</style>
      {resolvedAudio && <Audio src={resolvedAudio} />}
      {bgmSrc && <Audio src={staticFile(bgmSrc)} volume={0.18} loop />}

      {project.scenes.map((scene, index) => {
        const from = Math.max(0, Math.round(scene.startSec * fps));
        const end = Math.max(from + 1, Math.round(scene.endSec * fps));
        const durationInFrames = Math.max(1, end - from);
        const active =
          scene.useAlt && scene.alt
            ? { templateId: scene.alt.templateId, params: scene.alt.params, mediaPath: scene.alt.mediaPath }
            : { templateId: scene.templateId, params: scene.params, mediaPath: scene.mediaPath };

        const rawMediaPath = typeof active.params?.mediaPath === 'string'
          ? active.params.mediaPath
          : active.mediaPath ?? scene.mediaPath;
        const mappedMedia = mediaManifest[scene.id]?.file;
        const mediaSrc = rawMediaPath
          ? rawMediaPath.replace(/^media\//i, 'job-media/').replace(/^\//, '')
          : mappedMedia;
        const isEditorialMedia = ['bizgist-editorial','documentary-pro','editorial-vox','vox-editorial','lemmino-noir','magnates-cinema','kurz-motion','fern-investigative','second-look-classic'].includes(styleId);

        const requestedSfx = scene.params?.sfx ?? active.params?.sfx;
        const sfxName = typeof requestedSfx === 'string' && ALLOWED_SFX.has(requestedSfx)
          ? requestedSfx
          : 'whoosh';

        return (
          <Sequence key={scene.id} from={from} durationInFrames={durationInFrames}>
            <SceneComp templateId={active.templateId} params={active.params} mediaSrc={isEditorialMedia ? mediaSrc : undefined} styleId={styleId} />
            {!isEditorialMedia && mediaManifest[scene.id] && (
              <AbsoluteFill style={{ opacity: 0.58 }}>
                {mediaManifest[scene.id].type === 'video'
                  ? <OffthreadVideo src={staticFile(mediaManifest[scene.id].file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <Img src={staticFile(mediaManifest[scene.id].file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
              </AbsoluteFill>
            )}
            {enableSfx && (index > 0 || requestedSfx) && (
              <Audio src={staticFile(`sfx/${sfxName}.wav`)} volume={0.45} />
            )}
          </Sequence>
        );
      })}

      {showCaptions && <Captions words={project.words} />}
    </AbsoluteFill>
  );
};
