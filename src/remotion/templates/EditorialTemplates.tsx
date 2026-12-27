import React from 'react';
import { Easing, AbsoluteFill, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { ParamValue } from '../../parser/types';
import { parseListItem, parseRichText } from '../../parser/loomParser';
import { DynamicIcon } from './IconResolver';

interface EditorialProps {
  templateId: string;
  params: Record<string, ParamValue>;
  mediaSrc?: string;
  styleId?: string;
}

const str = (v: ParamValue | undefined, fallback = ''): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback;

const num = (v: ParamValue | undefined, fallback = 0): number =>
  typeof v === 'number' ? v : Number(v) || fallback;

const list = (v: ParamValue | undefined): string[] =>
  Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];

const EditorialBackdrop: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <AbsoluteFill
      style={{
        background: 'radial-gradient(circle at 50% 35%, #1E293B 0%, #0F172A 60%, #020617 100%)',
        fontFamily: '"Hind Siliguri", "Noto Sans Bengali", "Noto Sans", sans-serif',
        color: '#F8FAFC',
        overflow: 'hidden',
      }}
    >
      <AbsoluteFill
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 8,
          background: 'linear-gradient(90deg, #DC2626 0%, #FACC15 100%)',
        }}
      />
      <AbsoluteFill
        style={{
          boxShadow: 'inset 0 0 180px rgba(0,0,0,0.75)',
          pointerEvents: 'none',
        }}
      />
      {children}
    </AbsoluteFill>
  );
};

const HighlighterText: React.FC<{
  text: string;
  size?: number;
  dark?: boolean;
  align?: 'left' | 'center';
}> = ({ text, size = 58, dark = false, align = 'left' }) => {
  const frame = useCurrentFrame();
  const segments = parseRichText(text);
  const sweep = interpolate(frame, [6, 22], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp', easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  return (
    <div
      style={{
        fontSize: size,
        fontWeight: 900,
        lineHeight: 1.25,
        textAlign: align,
        color: dark ? '#0F172A' : '#F8FAFC',
        wordBreak: 'break-word',
      }}
    >
      {segments.map((seg, i) =>
        seg.highlight ? (
          <span
            key={i}
            style={{
              backgroundImage: 'linear-gradient(120deg, #FACC15 0%, #FDE047 100%)',
              backgroundRepeat: 'no-repeat',
              backgroundSize: `${sweep}% 88%`,
              backgroundPosition: '0 60%',
              color: '#0F172A',
              padding: '0 10px',
              margin: '0 2px',
            }}
          >
            {seg.text}
          </span>
        ) : (
          <span key={i}>{seg.text}</span>
        )
      )}
    </div>
  );
};

const EditorialCard: React.FC<{
  children: React.ReactNode;
  light?: boolean;
  tilt?: number;
  maxWidth?: number;
}> = ({ children, light = true, tilt = -1, maxWidth = 900 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 140, mass: 0.8 },
  });

  const y = interpolate(enter, [0, 1], [42, 0]);
  const scale = interpolate(enter, [0, 1], [0.92, 1]);
  const opacity = interpolate(enter, [0, 0.35], [0, 1], { extrapolateRight: 'clamp', easing: Easing.bezier(0.22, 1, 0.36, 1) });

  return (
    <div
      style={{
        width: '88%',
        maxWidth,
        backgroundColor: light ? '#FAF8F2' : '#111827',
        color: light ? '#0F172A' : '#F8FAFC',
        borderRadius: 6,
        borderTop: '8px solid #DC2626',
        padding: '44px 48px',
        boxShadow: '0 28px 64px rgba(0, 0, 0, 0.55)',
        transform: `perspective(1200px) rotateX(3deg) rotate(${tilt}deg) translateY(${y}px) scale(${scale})`,
        opacity,
      }}
    >
      {children}
    </div>
  );
};

export const EditorialSceneRenderer: React.FC<EditorialProps> = ({ templateId, params, mediaSrc, styleId = 'second-look-classic' }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const titleSize = isVertical ? 58 : 66;

  const wrapper: React.CSSProperties = {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: isVertical ? 170 : 110,
  };

  const renderBody = () => {
    switch (templateId) {
      case 'D01': {
        const title = str(params.title, 'ডকুমেন্টারি ফুটেজ');
        const sub = str(params.sub, 'FIELD FOOTAGE');
        return (
          <EditorialCard light={false} tilt={0}>
            <div style={{ color: '#F87171', fontSize: 24, fontWeight: 900, letterSpacing: 3, marginBottom: 18 }}>ফিল্ড ফুটেজ</div>
            <HighlighterText text={title} size={titleSize} align="left" />
            {sub && <div style={{ marginTop: 18, color: '#CBD5E1', fontSize: 28, fontWeight: 700 }}>{sub}</div>}
          </EditorialCard>
        );
      }
      case 'D02': {
        const title = str(params.title, 'আর্কাইভের ছবি');
        const source = str(params.source, 'AI / ARCHIVAL PHOTO');
        return (
          <EditorialCard light={true} tilt={0.5}>
            <div style={{ color: '#991B1B', fontSize: 22, fontWeight: 900, letterSpacing: 2, marginBottom: 16 }}>{source}</div>
            <HighlighterText text={title} size={titleSize} dark align="left" />
          </EditorialCard>
        );
      }
      case 'D03': {
        const title = str(params.title, 'সংবাদপত্রের শিরোনাম');
        const source = str(params.source, 'ARCHIVE • SPECIAL REPORT');
        return (
          <EditorialCard light={true} tilt={-0.7}>
            <div style={{ borderBottom: '3px solid #111827', paddingBottom: 12, marginBottom: 20, color: '#991B1B', fontSize: 22, fontWeight: 900, letterSpacing: 2 }}>{source}</div>
            <HighlighterText text={title} size={titleSize} dark align="left" />
            <div style={{ marginTop: 22, height: 8, width: '100%', background: 'linear-gradient(90deg,#FACC15 0%,#FDE047 65%,transparent 65%)' }} />
          </EditorialCard>
        );
      }
      case 'D05': {
        const word = str(params.word, str(params.title, 'সত্য'));
        const sub = str(params.sub);
        return (
          <EditorialCard light={false} tilt={0}>
            <div style={{ color: '#F87171', fontSize: 22, fontWeight: 900, letterSpacing: 3, marginBottom: 18 }}></div>
            <div style={{ textAlign: 'center', fontSize: isVertical ? 104 : 126, lineHeight: 1.12, fontWeight: 900, color: '#FDE047', textShadow: '0 0 34px rgba(250,204,21,.4)' }}>{word}</div>
            {sub && <div style={{ marginTop: 18, color: '#F8FAFC', fontSize: 28, fontWeight: 700, textAlign: 'center' }}>{sub}</div>}
          </EditorialCard>
        );
      }
      case 'D06': {
        const title = str(params.title, 'এখানেই ঘটেছিল ঘটনা');
        const place = str(params.place, str(params.label, 'LOCATION PIN'));
        return (
          <EditorialCard light={false} tilt={0}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 96, lineHeight: 1.1, color: '#F87171' }}>📍</div>
              <div style={{ color: '#F87171', fontSize: 22, fontWeight: 900, letterSpacing: 3, margin: '12px 0' }}></div>
              <HighlighterText text={title} size={titleSize} align="center" />
              <div style={{ marginTop: 16, color: '#CBD5E1', fontSize: 28, fontWeight: 800 }}>{place}</div>
            </div>
          </EditorialCard>
        );
      }

      case 'E102':
      case 'X402': {
        const no = str(params.no, '01');
        const title = str(params.title, 'অধ্যায়');
        const sub = str(params.sub);
        return (
          <EditorialCard light={false} tilt={0}>
            <div style={{ fontSize: 28, fontWeight: 800, color: '#FACC15', letterSpacing: 2, marginBottom: 12 }}>
              {title}
            </div>
            <HighlighterText text={title} size={titleSize} align="left" />
            {sub && (
              <div style={{ marginTop: 18, fontSize: 32, color: '#CBD5E1', fontWeight: 600 }}>
                {sub}
              </div>
            )}
          </EditorialCard>
        );
      }

      case 'E110':
      case 'X421':
      case 'X433': {
        const value = str(params.value, '100');
        const label = str(params.label);
        const sub = str(params.sub);
        const isMoney = templateId === 'X433';
        return (
          <EditorialCard light={false} tilt={-0.8}>
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontSize: isVertical ? 112 : 128,
                  fontWeight: 900,
                  color: isMoney ? '#4ADE80' : '#FACC15',
                  lineHeight: 1.05,
                }}
              >
                {value}
              </div>
              {label && (
                <div style={{ marginTop: 16, fontSize: 38, fontWeight: 700, color: '#F8FAFC' }}>
                  {label}
                </div>
              )}
              {sub && (
                <div
                  style={{
                    marginTop: 14,
                    display: 'inline-block',
                    backgroundColor: '#DC2626',
                    color: '#FFFFFF',
                    padding: '6px 18px',
                    fontSize: 26,
                    fontWeight: 700,
                  }}
                >
                  {sub}
                </div>
              )}
            </div>
          </EditorialCard>
        );
      }

      case 'E111':
      case 'X427': {
        const target = Math.min(100, Math.max(0, num(params.value, 70)));
        const label = str(params.label);
        const progress = interpolate(frame, [4, 34], [0, target], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp', easing: Easing.bezier(0.22, 1, 0.36, 1),
        });
        return (
          <EditorialCard light={true} tilt={0.8}>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#DC2626', marginBottom: 8 }}>
              DATA BRIEF
            </div>
            <div style={{ fontSize: 112, fontWeight: 900, color: '#0F172A', lineHeight: 1 }}>
              {Math.round(progress)}%
            </div>
            <div
              style={{
                width: '100%',
                height: 28,
                backgroundColor: '#E2E8F0',
                marginTop: 22,
                overflow: 'hidden',
              }}
            >
              <div style={{ width: `${progress}%`, height: '100%', backgroundColor: '#DC2626' }} />
            </div>
            {label && <div style={{ marginTop: 20, fontSize: 36, fontWeight: 800 }}>{label}</div>}
          </EditorialCard>
        );
      }

      case 'E120':
      case 'X448': {
        const title = str(params.title);
        const items = list(params.items).map(parseListItem);
        return (
          <EditorialCard light={true} tilt={-0.6}>
            {title && (
              <div style={{ marginBottom: 24 }}>
                <HighlighterText text={title} size={46} dark align="left" />
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {items.map((item, idx) => {
                const startF = item.atSec !== undefined ? Math.round(item.atSec * fps) : idx * 14;
                const sp = spring({
                  frame: Math.max(0, frame - startF),
                  fps,
                  config: { damping: 16, stiffness: 160 },
                });
                const visible = frame >= startF;
                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 18,
                      borderLeft: '6px solid #DC2626',
                      backgroundColor: '#FFFFFF',
                      padding: '14px 20px',
                      boxShadow: '0 6px 18px rgba(15,23,42,0.08)',
                      opacity: visible ? sp : 0,
                      transform: `translateX(${interpolate(sp, [0, 1], [-24, 0])}px)`,
                    }}
                  >
                    <DynamicIcon name={item.icon} size={32} color="#DC2626" />
                    <div style={{ fontSize: 36, fontWeight: 800, color: '#0F172A' }}>
                      {item.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </EditorialCard>
        );
      }

      case 'E130':
      case 'X451':
      case 'X452': {
        const isWrongRight = templateId === 'X451';
        const leftText = isWrongRight ? str(params.wrong) : str(params.before);
        const rightText = isWrongRight ? str(params.right) : str(params.after);
        const leftTag = isWrongRight ? 'ভুল ধারণা' : 'আগে';
        const rightTag = isWrongRight ? 'আসল তথ্য' : 'পরে';
        return (
          <div
            style={{
              display: 'flex',
              flexDirection: isVertical ? 'column' : 'row',
              gap: 24,
              width: '88%',
              maxWidth: 940,
            }}
          >
            <EditorialCard light={false} tilt={-0.8}>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#F87171', marginBottom: 10 }}>
                {leftTag}
              </div>
              <div style={{ fontSize: 44, fontWeight: 900 }}>{leftText}</div>
            </EditorialCard>
            <EditorialCard light={true} tilt={0.8}>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#15803D', marginBottom: 10 }}>
                {rightTag}
              </div>
              <div style={{ fontSize: 44, fontWeight: 900 }}>{rightText}</div>
            </EditorialCard>
          </div>
        );
      }

      case 'E140':
      case 'X481':
      case 'X496': {
        const iconName = str(params.icon, 'lightbulb');
        const mainText = templateId === 'X481' ? str(params.label) : str(params.title);
        const subText = templateId === 'X481' ? str(params.sub) : str(params.label, 'নোট');
        return (
          <EditorialCard light={true} tilt={0.6}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
              <div
                style={{
                  width: 104,
                  height: 104,
                  borderRadius: 12,
                  backgroundColor: '#0F172A',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <DynamicIcon name={iconName} size={54} color="#FACC15" />
              </div>
              <div>
                {subText && (
                  <div style={{ fontSize: 26, fontWeight: 800, color: '#DC2626', marginBottom: 6 }}>
                    {subText}
                  </div>
                )}
                <HighlighterText text={mainText} size={48} dark align="left" />
              </div>
            </div>
          </EditorialCard>
        );
      }

      case 'E199':
      case 'X498':
      case 'X500': {
        const title = str(params.title, 'ধন্যবাদ!');
        const button = str(params.button);
        const sub = str(params.sub);
        return (
          <EditorialCard light={false} tilt={0}>
            <div style={{ textAlign: 'center' }}>
              <HighlighterText text={title} size={titleSize} align="center" />
              {sub && (
                <div style={{ marginTop: 16, fontSize: 32, color: '#CBD5E1', fontWeight: 600 }}>
                  {sub}
                </div>
              )}
              {button && (
                <div
                  style={{
                    display: 'inline-block',
                    marginTop: 26,
                    backgroundColor: '#DC2626',
                    color: '#FFFFFF',
                    padding: '14px 36px',
                    fontSize: 34,
                    fontWeight: 900,
                    borderRadius: 4,
                  }}
                >
                  {button}
                </div>
              )}
            </div>
          </EditorialCard>
        );
      }

      case 'E101':
      case 'X401':
      case 'X408':
      case 'X415':
      default: {
        const kicker = str(params.kicker, str(params.cover, 'ANALYSIS'));
        const title = str(params.title, str(params.label, 'শিরোনাম'));
        const stamp = str(params.stamp);
        return (
          <EditorialCard light={true} tilt={-1}>
            <div
              style={{
                display: 'inline-block',
                backgroundColor: '#DC2626',
                color: '#FFFFFF',
                padding: '5px 16px',
                fontSize: 24,
                fontWeight: 800,
                marginBottom: 16,
              }}
            >
              {kicker}
            </div>
            <HighlighterText text={title} size={titleSize} dark align="left" />
            {stamp && (
              <div
                style={{
                  marginTop: 22,
                  fontSize: 28,
                  fontWeight: 800,
                  color: '#475569',
                  borderTop: '2px solid #CBD5E1',
                  paddingTop: 12,
                }}
              >
                — {stamp}
              </div>
            )}
          </EditorialCard>
        );
      }
    }
  };

  if (mediaSrc) {
    const extension = mediaSrc.split('?')[0].toLowerCase().split('.').pop() || '';
    const isVideo = extension === 'mp4' || extension === 'webm';
    const headline = str(params.title, str(params.headline, str(params.word, '')));
    const subtext = str(params.sub, str(params.subtext, str(params.description, '')));
    const extra = str(params.extra, str(params.place, str(params.label, '')));
    const themes: Record<string, {accent:string;scrim:string;font:number;align:'left'|'center';letterbox:boolean;frame:string}> = {
      'vox-editorial': {accent:'#F5D547',scrim:'linear-gradient(90deg,rgba(13,17,19,.72),rgba(13,17,19,.18) 72%)',font:68,align:'left',letterbox:false,frame:'none'},
      'lemmino-noir': {accent:'#FFFFFF',scrim:'linear-gradient(180deg,rgba(0,0,0,.05),rgba(0,0,0,.18) 48%,rgba(0,0,0,.78))',font:58,align:'center',letterbox:true,frame:'none'},
      'magnates-cinema': {accent:'#F5B841',scrim:'linear-gradient(180deg,rgba(5,5,7,.08),rgba(5,5,7,.28) 35%,rgba(5,5,7,.94))',font:74,align:'left',letterbox:false,frame:'2px solid rgba(245,184,65,.48)'},
      'kurz-motion': {accent:'#8BE9FD',scrim:'linear-gradient(135deg,rgba(12,18,55,.48),rgba(4,8,25,.82))',font:64,align:'left',letterbox:false,frame:'1px solid rgba(139,233,253,.6)'},
      'fern-investigative': {accent:'#D7A45B',scrim:'linear-gradient(180deg,rgba(2,22,25,.12),rgba(2,22,25,.86))',font:64,align:'left',letterbox:false,frame:'1px solid rgba(215,164,91,.55)'},
      'second-look-classic': {accent:'#E8B84B',scrim:'linear-gradient(180deg,rgba(0,0,0,.02),rgba(0,0,0,.12) 42%,rgba(0,0,0,.82))',font:68,align:'left',letterbox:false,frame:'none'},
    };
    const theme = themes[styleId || 'second-look-classic'] || themes['second-look-classic'];
    const zoom = interpolate(frame, [0, Math.max(1, fps * 8)], [1, styleId === 'magnates-cinema' ? 1.10 : 1.06], {extrapolateLeft:'clamp',extrapolateRight:'clamp'});
    const tracking = styleId === 'lemmino-noir' ? '0.12em' : 'normal';
    return (
      <AbsoluteFill style={{backgroundColor:'#050807',overflow:'hidden',fontFamily:'"Hind Siliguri","Noto Sans Bengali",sans-serif'}}>
        <AbsoluteFill style={{transform:isVideo ? undefined : 'scale(' + zoom + ')'}}>
          {isVideo ? <OffthreadVideo src={staticFile(mediaSrc)} muted style={{width:'100%',height:'100%',objectFit:'cover'}}/> : <Img src={staticFile(mediaSrc)} style={{width:'100%',height:'100%',objectFit:'cover'}}/>}
        </AbsoluteFill>
        <AbsoluteFill style={{background:theme.scrim}}/>
        {(styleId === 'vox-editorial' || styleId === 'fern-investigative') && <div style={{position:'absolute',inset:0,opacity:.11,backgroundImage:'repeating-linear-gradient(0deg,rgba(255,255,255,.12) 0px,transparent 1px,transparent 4px)'}}/>}
        {styleId === 'lemmino-noir' && <><div style={{position:'absolute',top:0,left:0,right:0,height:'13%',background:'#000'}}/><div style={{position:'absolute',bottom:0,left:0,right:0,height:'13%',background:'#000'}}/><div style={{position:'absolute',inset:0,boxShadow:'inset 0 0 180px rgba(0,0,0,.65)'}}/></>}
        {styleId === 'magnates-cinema' && <div style={{position:'absolute',inset:0,boxShadow:'inset 0 0 100px rgba(245,184,65,.16), inset 0 0 220px rgba(0,0,0,.72)'}}/>}
        <div style={{position:'absolute',left:styleId==='lemmino-noir'?'12%':isVertical?42:76,right:styleId==='lemmino-noir'?'12%':isVertical?42:76,bottom:'14%',display:'flex',flexDirection:'column',alignItems:theme.align==='center'?'center':'flex-start',textAlign:theme.align,gap:14,border:theme.frame,padding:styleId==='kurz-motion'?'24px 28px':styleId==='fern-investigative'?'20px 24px':0,background:styleId==='kurz-motion'?'rgba(10,20,48,.28)':styleId==='fern-investigative'?'rgba(3,24,27,.22)':'transparent',backdropFilter:styleId==='kurz-motion'?'blur(12px)':'none'}}>
          {headline && <div style={{color:'#fff',fontSize:theme.font,lineHeight:1.2,fontWeight:900,letterSpacing:tracking,textShadow:'0 4px 22px rgba(0,0,0,.9)',maxWidth:'100%',wordBreak:'break-word'}}>{styleId==='vox-editorial' ? <span style={{backgroundImage:'linear-gradient(transparent 58%,' + theme.accent + ' 58%,' + theme.accent + ' 90%,transparent 90%)',backgroundSize:interpolate(frame,[5,24],[0,100],{extrapolateLeft:'clamp',extrapolateRight:'clamp'}) + '% 100%',backgroundRepeat:'no-repeat'}}>{headline}</span> : headline}</div>}
          {subtext && <div style={{color:styleId==='second-look-classic'?'#F4D28A':'#F1F5F9',fontSize:30,lineHeight:1.35,fontWeight:700,textShadow:'0 3px 14px rgba(0,0,0,.9)'}}>{subtext}</div>}
          {extra && (styleId==='magnates-cinema' || styleId==='fern-investigative') && <div style={{marginTop:8,padding:'10px 18px',background:styleId==='magnates-cinema'?'linear-gradient(110deg,#F5B841,#8C2635)':'rgba(3,24,27,.7)',color:theme.accent,fontSize:25,fontWeight:900,borderLeft:'3px solid ' + theme.accent}}>{extra}</div>}
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <EditorialBackdrop>
      <div style={wrapper}>{renderBody()}</div>
    </EditorialBackdrop>
  );
};

const BIZ_GOLD='#EAB308';
const BIZ_RED='#E53935';
const bizRead=(p:Record<string,ParamValue>):Record<string,unknown>=>{const d=p.data;if(d&&typeof d==='object'&&!Array.isArray(d))return d as Record<string,unknown>;if(typeof d==='string'){try{return JSON.parse(d)}catch{return {}}}return {}};
const bizText=(v:unknown,f='')=>typeof v==='string'||typeof v==='number'?String(v):f;
export const BizGistSceneRenderer:React.FC<EditorialProps>=({params,mediaSrc})=>{
 const frame=useCurrentFrame();const {fps,width,height}=useVideoConfig();const vertical=height>width;const unit=vertical?width/1080:width/1920;
 const margin=vertical?width*.075:width*.055;const bottom=vertical?height*.105:height*.095;
 const title=str(params.title,str(params.headline,str(params.label)));const kicker=str(params.kicker);const archive=str(params.archiveLabel,str(params.archive_label));const credit=str(params.credit);
 const tone=str(params.tone,'white');const color=tone==='gold'?BIZ_GOLD:tone==='crimson'?BIZ_RED:'#FFFFFF';const data=bizRead(params);const kind=str(params.template,'editorial');
 const ext=mediaSrc?.split('?')[0].toLowerCase().split('.').pop()||'';const isVideo=ext==='mp4'||ext==='webm';
 const entry=spring({frame,fps,config:{damping:18,stiffness:125,mass:.75}});const y=interpolate(entry,[0,1],[vertical?54:38,0]);const opacity=interpolate(frame,[0,12],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});const zoom=interpolate(frame,[0,Math.max(1,fps*8)],[1,1.075],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});const panX=interpolate(frame,[0,Math.max(1,fps*8)],[vertical?-8:8,vertical?8:-8],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});const panY=interpolate(frame,[0,Math.max(1,fps*8)],[6,-6],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});
 let graphic:React.ReactNode=null;
 if(kind==='dot-matrix'&&Number.isFinite(Number(data.total))&&Number.isFinite(Number(data.highlight??data.highlightCount))){const total=Math.max(1,Math.min(1000,Number(data.total)));const hi=Math.max(0,Math.min(total,Number(data.highlight??data.highlightCount)));graphic=<svg viewBox="0 0 1000 500" style={{position:'absolute',inset:vertical?'14% 3% 28%':'8% 8% 22%',width:'94%',height:'70%'}}>{Array.from({length:total},(_,i)=>{const lit=i<hi;const glow=lit?interpolate(frame,[8+i*.025,14+i*.025],[.22,.9],{extrapolateLeft:'clamp',extrapolateRight:'clamp'}):.22;return <circle key={i} cx={10+(i%50)*20} cy={10+Math.floor(i/50)*20} r={lit?6:4} fill={lit?BIZ_GOLD:'#FFF'} opacity={glow}/>})}</svg>}
 if(kind==='comparison-bars'){const a=Number(data.topValue)||0;const b=Number(data.bottomValue)||0;const max=Math.max(1,a);const progress=spring({frame,fps,config:{damping:20,stiffness:90}});const bw=vertical?width*.82:width*.72;graphic=<div style={{position:'absolute',left:(width-bw)/2,top:vertical?height*.27:height*.25,width:bw,display:'flex',flexDirection:'column',gap:vertical?30:36}}>{[{label:bizText(data.topLabel,'তুলনা ১'),value:a,color:BIZ_GOLD},{label:bizText(data.bottomLabel,'তুলনা ২'),value:b,color:'#FFF'}].map((v,i)=><div key={i}><div style={{display:'flex',justifyContent:'space-between',fontSize:(vertical?27:30)*unit,fontWeight:800,marginBottom:10}}><span>{v.label}</span><span>{v.value}</span></div><div style={{height:vertical?54:62,background:'rgba(255,255,255,.13)'}}><div style={{height:'100%',width:(v.value/max*100*progress)+'%',background:v.color}}/></div></div>)}</div>}
 if(kind==='route-map'&&bizText(data.from).trim()&&bizText(data.to).trim()&&bizText(data.from)!==bizText(data.to)){const progress=interpolate(frame,[5,55],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});const from=bizText(data.from);const to=bizText(data.to);const waypoints=Array.isArray(data.waypoints)?data.waypoints:[];graphic=<svg viewBox="0 0 1000 560" style={{position:'absolute',inset:vertical?'15% 2% 26%':'9% 8% 22%',width:'96%',height:'70%'}}><rect width="1000" height="560" fill="#18222B"/><path d="M70 100 L220 62 345 112 390 205 335 280 250 330 170 300 90 225Z M520 70 L660 55 760 112 730 205 820 255 760 360 640 340 590 250 500 210Z M350 390 L470 350 550 410 500 520 390 500Z" fill="#C9B48C"/><path d="M170 220 Q370 40 590 180 T820 280" fill="none" stroke="#D32F2F" strokeWidth="7" strokeDasharray="16 12" strokeDashoffset={1000*(1-progress)}/>{[{x:170,y:220,label:from},{x:820,y:280,label:to}].map((v,i)=><g key={i}><circle cx={v.x} cy={v.y} r="17" fill="none" stroke="#D32F2F" strokeWidth="7"/><circle cx={v.x} cy={v.y} r="5" fill="#FFF"/><rect x={v.x-68} y={v.y+25} width="136" height="38" rx="5" fill="rgba(0,0,0,.78)"/><text x={v.x} y={v.y+51} fill="#FFF" fontSize="22" textAnchor="middle">{v.label}</text></g>)}{waypoints.slice(0,6).map((v:unknown,i:number)=><text key={i} x={330+i*45} y={120+i*22} fill="#FFF" fontSize="18">{bizText(v)}</text>)}</svg>}
 if(kind==='stamp-debunk'){const sp=spring({frame:Math.max(0,frame-8),fps,config:{damping:7,stiffness:240,mass:.55}});const shake=frame>=8&&frame<=17?Math.sin((frame-8)*3.2)*(1-(frame-8)/10)*7:0;const s=interpolate(sp,[0,1],[2.4,1]);graphic=<div style={{position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',transform:'translateX('+shake+'px)'}}><div style={{transform:'rotate(-8deg) scale('+s+')',border:'10px double '+BIZ_RED,color:BIZ_RED,padding:vertical?'18px 42px':'22px 58px',fontSize:(vertical?112:140)*unit,fontWeight:1000,opacity:sp}}>{bizText(data.stampText,'জাল')}</div></div>}
 return <AbsoluteFill style={{background:'#080B0D',overflow:'hidden',fontFamily:'"Hind Siliguri","Noto Sans Bengali",sans-serif',color:'#FFF'}}>{mediaSrc?<AbsoluteFill style={{transform:'scale('+zoom+') translate('+panX+'px,'+panY+'px)',transformOrigin:'center center'}}>{isVideo?<OffthreadVideo src={staticFile(mediaSrc)} muted style={{width:'100%',height:'100%',objectFit:'cover'}}/>:<Img src={staticFile(mediaSrc)} style={{width:'100%',height:'100%',objectFit:'cover'}}/>}</AbsoluteFill>:<AbsoluteFill style={{background:'#18222B'}}/>}<AbsoluteFill style={{background:'linear-gradient(to top, rgba(0,0,0,0.86) 0%, rgba(0,0,0,0.42) 38%, rgba(0,0,0,0) 72%)'}}/>{graphic}{archive&&<div style={{position:'absolute',top:vertical?'7%':'8%',left:margin,display:'flex',background:'rgba(0,0,0,0.68)',fontSize:(vertical?24:20)*unit,fontWeight:700,maxWidth:'78%'}}><div style={{width:3,background:BIZ_GOLD}}/><div style={{padding:'8px 14px'}}>{archive}</div></div>}{kind!=='stamp-debunk'&&<div style={{position:'absolute',left:margin,right:margin,bottom,display:'flex',flexDirection:'column',alignItems:'flex-start',gap:vertical?10:8,maxWidth:vertical?'86%':'70%',opacity,transform:'translateY('+y+'px)'}}>{kicker&&<div style={{background:BIZ_GOLD,color:'#111',padding:'6px 14px',fontSize:(vertical?22:19)*unit,fontWeight:900,borderRadius:3}}>{kicker}</div>}{title&&<div style={{color,fontSize:(vertical?82:72)*unit,lineHeight:1.12,fontWeight:900,wordBreak:'break-word',textShadow:'0 3px 12px rgba(0,0,0,.72)'}}>{title}</div>}</div>}{credit&&<div style={{position:'absolute',right:margin,bottom:vertical?'4.2%':'3.5%',color:'rgba(255,255,255,0.6)',fontSize:11*unit,maxWidth:vertical?'32%':'24%',textAlign:'right'}}>{credit}</div>}</AbsoluteFill>;
};
