import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { parseLoomBundle } from '../parser/loomParser';
import type { ParsedLoomProject } from '../parser/types';
import { Captions } from './Captions';
import { getStyleById } from './styles/registry';
import { ProCinemaScene, PRO_CINEMA_TEMPLATE_IDS } from './templates/ProCinemaModules';
import { MotionExplainerScene, MOTION_EXPLAINER_TEMPLATE_IDS } from './MotionExplainerModules';
import { CrimsonInvestigativeScene } from '../components/CrimsonInvestigativeScene';
import { DocumentaryMapScene, DocumentaryXrayScene, DocumentaryArchiveScene, DocumentaryStatOverlay } from './DocumentaryModules';

const SCENE_TRANSITION_FRAMES = 7;
const SceneTransition: React.FC<{ kind: number | 'glitch-bar' | 'whip-zoom' | 'crossfade'; children: React.ReactNode; direction?: number }> = ({ kind, children, direction = 1 }) => {
  const frame = useCurrentFrame();
  const glitch = kind === 'glitch-bar';
  const whipCut = kind === 'whip-zoom';
  const transitionFrames = glitch ? 5 : SCENE_TRANSITION_FRAMES;
  const progress = interpolate(frame, [0, transitionFrames], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic),
  });
  const scale = 1.03 - 0.03 * progress;
  const flash = kind === 1 ? Math.sin(Math.PI * progress) : 0;
  const whip = whipCut ? (1-progress)*70*direction : 0;
  return (
    <AbsoluteFill style={{
      opacity: progress,
      transform: whipCut ? `translateX(${whip}px) scale(${1.04-progress*.04})` : `scale(${scale})`,
      filter: whipCut ? `blur(${(1-progress)*9}px)` : glitch ? `contrast(${1 + (1-progress)*.8})` : undefined,
      transformOrigin: 'center center',
    }}>
      {children}
      {glitch && frame < 6 && <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
        {[0,1,2,3,4,5].map((bar) => {
          const y = [8,21,39,57,76,91][bar];
          const colors = ['#DC2626','#F59E0B','#FFFFFF','#DC2626','#FFFFFF','#F59E0B'];
          const offset = ((frame + bar * 2) % 6 - 3) * (bar % 2 ? 18 : -14);
          return <div key={bar} style={{ position: 'absolute', top: y + '%', left: 0, width: (55 + ((bar * 17) % 44)) + '%', height: (bar % 2 ? 3 : 7) + 'px', opacity: interpolate(frame, [0,2,5], [0,1,0], { extrapolateRight: 'clamp' }), background: colors[bar], boxShadow: '0 0 16px ' + colors[bar], filter: 'drop-shadow(-2px 0 rgba(0,255,255,.55)) drop-shadow(2px 0 rgba(255,0,0,.55))', transform: 'translateX(' + offset + 'px)' }} />;
        })}
      </AbsoluteFill>}
      {kind === 1 && flash > 0.001 && (
        <AbsoluteFill style={{
          pointerEvents: 'none', opacity: flash,
          background: 'linear-gradient(105deg, rgba(255,210,120,0) 0%, rgba(255,205,110,.22) 28%, rgba(255,245,205,.48) 48%, rgba(198,92,34,.20) 68%, rgba(255,210,120,0) 100%)',
          transform: `translateX(${(progress - 0.5) * 140}px) scale(1.18)`, mixBlendMode: 'screen',
        }} />
      )}
    </AbsoluteFill>
  );
};

const SceneCamera: React.FC<{ children: React.ReactNode; disableZoom?: boolean }> = ({ children, disableZoom = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const captionsEnabled = showCaptions || showSubtitles;
  const progress = interpolate(frame, [0, fps * 3], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  return <AbsoluteFill style={{ transform: disableZoom ? 'none' : 'scale(' + (1 + 0.07 * progress) + ') translateX(' + ((progress - 0.5) * 0.25) + '%)', transformOrigin: 'center center' }}>{children}</AbsoluteFill>;
};

const DocumentaryFootageScene: React.FC<{src?:string;type?:'video'|'image';headline:string;startFrom?:number;statValue?:string;statLabel?:string}> = ({src,type,headline,startFrom=0,statValue='',statLabel=''}) => {
  const frame=useCurrentFrame();
  const {fps}=useVideoConfig();
  const zoom=1.0+0.07*interpolate(frame,[0,fps*5],[0,1],{extrapolateRight:'clamp',easing:Easing.out(Easing.cubic)});
  return <AbsoluteFill style={{background:'#17211c'}}>
    {src && type==='video' ? <OffthreadVideo src={staticFile(src)} startFrom={startFrom} muted style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale('+zoom+')'}} /> : src ? <Img src={staticFile(src)} style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale('+zoom+')'}} /> : <AbsoluteFill style={{background:'linear-gradient(135deg,#263b31,#101b16)'}}/>}
    <AbsoluteFill style={{background:'linear-gradient(180deg,rgba(0,0,0,.04) 35%,rgba(0,0,0,.82) 100%)'}} />
    {statValue && statLabel && <DocumentaryStatOverlay value={statValue} label={statLabel} />}
    <div style={{position:'absolute',left:'6%',right:'6%',bottom:'8%',display:'flex',alignItems:'stretch',gap:18,maxWidth:'90%'}}>
      <div style={{width:5,flexShrink:0,background:'#D6A84B',boxShadow:'0 2px 14px rgba(0,0,0,.8)'}} />
      <div style={{color:'#fff',fontFamily:'"Hind Siliguri","Noto Sans Bengali",sans-serif',fontSize:'clamp(28px,5.2vw,78px)',lineHeight:1.18,fontWeight:900,textShadow:'0 3px 18px rgba(0,0,0,.95)',filter:'drop-shadow(0 4px 10px rgba(0,0,0,.85))'}}>{headline}</div>
    </div>
  </AbsoluteFill>;
};

export interface MainVideoProps {
  project?: ParsedLoomProject;
  rawLoom?: string;
  styleId?: string;
  audioSrc?: string;
  enableSfx?: boolean;
  bgmSrc?: string;
  mediaManifest?: Record<string, { type: 'video' | 'image'; file: string; startFrom?: number }>;
  showCaptions?: boolean;
  showSubtitles?: boolean;
  renderMode?: 'documentary' | 'motion-explainer' | 'crimson_investigative' | 'standard';
  totalDurationSec?: number;
  srtCueLocked?: boolean;
  fps?: number;
}

export const MainVideo: React.FC<MainVideoProps> = ({
  project: directProject,
  rawLoom,
  styleId = 'bizgist-editorial',
  audioSrc,
  enableSfx = false,
  bgmSrc,
  mediaManifest = {},
  showCaptions = false,
  showSubtitles = false,
  renderMode = 'standard',
  totalDurationSec,
  srtCueLocked = false,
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

  const totalSec = Math.max(totalDurationSec ?? project.durationSec, project.durationSec);
  const normalizedScenes = [...project.scenes].sort((a, b) => a.startSec - b.startSec).map((scene) => ({
    ...scene,
    endSec: srtCueLocked ? Math.min(totalSec, Number(scene.endSec || totalSec)) : Math.min(totalSec, Math.max(scene.startSec + 1 / fps, Number(scene.endSec || totalSec))),
  }));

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
      <style>{`
        @font-face{font-family:'Hind Siliguri';src:url(${staticFile('fonts/HindSiliguri-Regular.ttf')}) format('truetype');font-weight:400;font-display:swap}
        @font-face{font-family:'Hind Siliguri';src:url(${staticFile('fonts/HindSiliguri-Bold.ttf')}) format('truetype');font-weight:700;font-display:swap}
        @font-face{font-family:'Noto Sans Bengali';src:url(${staticFile('fonts/NotoSansBengali-Regular.ttf')}) format('truetype');font-weight:400;font-display:swap}
        @font-face{font-family:'Noto Sans Bengali';src:url(${staticFile('fonts/NotoSansBengali-Bold.ttf')}) format('truetype');font-weight:700;font-display:swap}
      `}</style>
      {resolvedAudio && <Audio src={resolvedAudio} volume={1.0} />}
      {bgmSrc && <Audio src={staticFile(bgmSrc)} volume={(f) => {
        const fadeIn = Math.min(1, Math.max(0, f / (fps * 1.2)));
        const fadeOut = Math.min(1, Math.max(0, ((totalSec + 1) * fps - f) / (fps * 2.5)));
        return 0.055 * fadeIn * fadeOut;
      }} />}
      {enableSfx && normalizedScenes.map((scene) => {
        const rawData = scene.params?.data;
        const data = rawData && typeof rawData === 'object' && !Array.isArray(rawData) ? rawData as Record<string, unknown> : {};
        const cue = String(data.sfx || '').toLowerCase();
        if (!['glitch','click','pop','slam','whoosh','highlight','stamp','slap','tick'].includes(cue)) return null;
        return <Sequence key={'sfx-' + scene.id} from={Math.max(0, Math.round(scene.startSec * fps) - 2)} durationInFrames={28}>
          <Audio src={staticFile('sfx/' + cue + '.wav')} volume={0.2} />
        </Sequence>;
      })}

      {normalizedScenes.map((scene, index) => {
        const sceneStart = Math.max(0, Math.round(scene.startSec * fps));
        const end = Math.max(sceneStart + 1, Math.round(scene.endSec * fps));
        const from = srtCueLocked ? sceneStart : Math.max(0, sceneStart - (index > 0 ? SCENE_TRANSITION_FRAMES : 0));
        const durationInFrames = Math.max(1, end - from);
        const active =
          scene.useAlt && scene.alt
            ? { templateId: scene.alt.templateId, params: scene.alt.params, mediaPath: scene.alt.mediaPath }
            : { templateId: scene.templateId, params: scene.params, mediaPath: scene.mediaPath };
        const sceneTemplateId = typeof active.params?.template === 'string' ? active.params.template : active.templateId;
        const nestedData = active.params?.data;
        const sceneData = {
          ...active.params,
          ...(nestedData && typeof nestedData === 'object' && !Array.isArray(nestedData) ? nestedData : {}),
        };
        const isProCinema = PRO_CINEMA_TEMPLATE_IDS.includes(sceneTemplateId.toLowerCase());
        const isMotionExplainer = renderMode === 'motion-explainer' || MOTION_EXPLAINER_TEMPLATE_IDS.includes(sceneTemplateId.toLowerCase());
        const mappedMedia = mediaManifest[scene.id]?.file;
        const mediaSrc = mappedMedia;
        const isCrimsonFootage = renderMode === 'crimson_investigative' && sceneTemplateId.toLowerCase() === 'crimson-footage-hook';
        const transitionKind: number | 'glitch-bar' | 'whip-zoom' | 'crossfade' = renderMode === 'documentary' ? 'whip-zoom' : String(sceneData.transition || '') === 'glitch-bar' ? 'glitch-bar' : String(sceneData.transition || '') === 'whip-zoom' ? 'whip-zoom' : (index - 1) % 3;
        const isEditorialMedia = renderMode === 'documentary' || isCrimsonFootage || isProCinema || ['bizgist-editorial','ki-keno-kivabe','documentary-pro','editorial-vox','vox-editorial','lemmino-noir','magnates-cinema','kurz-motion','fern-investigative','second-look-classic'].includes(styleId);
        const disableCameraZoom = renderMode === 'documentary' || /(?:map|x-?ray|radar-map)/i.test(sceneTemplateId);
        const isDocumentaryMap = sceneTemplateId.toLowerCase() === 'documentary-map-hook' || sceneTemplateId.toLowerCase() === 'documentary-map';
        const isDocumentaryXray = sceneTemplateId.toLowerCase() === 'documentary-xray';
        const isDocumentaryArchive = sceneTemplateId.toLowerCase() === 'documentary-archive-paper';
        const renderedScene = renderMode === 'documentary'
          ? isDocumentaryMap
            ? <DocumentaryMapScene src={mediaSrc} headline={String(sceneData.headline || sceneData.title || '')} kicker={String(sceneData.kicker || 'অবস্থান বিশ্লেষণ')} />
            : isDocumentaryXray
              ? <DocumentaryXrayScene src={mediaSrc} headline={String(sceneData.headline || sceneData.title || '')} kicker={String(sceneData.kicker || 'ভেতরের গঠন')} />
              : isDocumentaryArchive
                ? <DocumentaryArchiveScene src={mediaSrc} headline={String(sceneData.headline || sceneData.title || '')} excerpt={String(sceneData.subtitle || sceneData.excerpt || '')} kicker={String(sceneData.kicker || 'আর্কাইভ নথি')} />
                : <DocumentaryFootageScene src={mediaSrc} type={mediaManifest[scene.id]?.type} startFrom={mediaManifest[scene.id]?.startFrom} headline={String(sceneData.headline || sceneData.title || '')} statValue={String(sceneData.value ?? sceneData.total ?? '')} statLabel={String(sceneData.label ?? '')} />
          : renderMode === 'crimson_investigative'
            ? <CrimsonInvestigativeScene templateId={sceneTemplateId} data={sceneData} mediaSrc={mediaSrc} mediaType={mediaManifest[scene.id]?.type} mediaStartFrom={mediaManifest[scene.id]?.startFrom} />
            : isMotionExplainer
              ? <MotionExplainerScene templateId={sceneTemplateId} data={sceneData} />
              : isProCinema
                ? <ProCinemaScene templateId={sceneTemplateId} data={sceneData} />
                : <SceneComp templateId={active.templateId} params={active.params} mediaSrc={isEditorialMedia ? mediaSrc : undefined} styleId={styleId} />;


        return (
          <Sequence key={scene.id} from={from} durationInFrames={durationInFrames}>
            {index === 0 || srtCueLocked ? <AbsoluteFill>
              <SceneCamera disableZoom={disableCameraZoom}>{renderedScene}</SceneCamera>
              {!isEditorialMedia && mediaManifest[scene.id] && (
                <AbsoluteFill style={{ opacity: 0.58 }}>
                  {mediaManifest[scene.id].type === 'video'
                    ? <OffthreadVideo src={staticFile(mediaManifest[scene.id].file)} startFrom={mediaManifest[scene.id]?.startFrom||0} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <Img src={staticFile(mediaManifest[scene.id].file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                </AbsoluteFill>
              )}
            </AbsoluteFill> : (
              <SceneTransition kind={transitionKind} direction={index%2===0?1:-1}>
                <AbsoluteFill>
              <SceneCamera>{renderedScene}</SceneCamera>
              {!isEditorialMedia && mediaManifest[scene.id] && (
                <AbsoluteFill style={{ opacity: 0.58 }}>
                  {mediaManifest[scene.id].type === 'video'
                    ? <OffthreadVideo src={staticFile(mediaManifest[scene.id].file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <Img src={staticFile(mediaManifest[scene.id].file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                </AbsoluteFill>
              )}
            </AbsoluteFill>
              </SceneTransition>
            )}
          </Sequence>
        );
      })}

      {renderMode === 'documentary' && <div style={{position:'absolute',top:'3.5%',right:'5%',zIndex:20,fontFamily:'"Hind Siliguri","Noto Sans Bengali",sans-serif',fontSize:'clamp(15px,1.5vw,25px)',fontWeight:900,color:'rgba(255,255,255,.88)',textShadow:'0 2px 12px rgba(0,0,0,.95)',letterSpacing:'.02em'}}>তথ্য দিগন্ত</div>}
      {captionsEnabled && renderMode === 'standard' && <Captions words={project.words} />}
    </AbsoluteFill>
  );
};
