import React from 'react';
import { AbsoluteFill, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { ParamValue } from '../../parser/types';
import { parseListItem, parseRichText } from '../../parser/loomParser';
import { DynamicIcon } from './IconResolver';

interface EditorialProps {
  templateId: string;
  params: Record<string, ParamValue>;
  mediaSrc?: string;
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
    extrapolateRight: 'clamp',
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
  const opacity = interpolate(enter, [0, 0.35], [0, 1], { extrapolateRight: 'clamp' });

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

export const EditorialSceneRenderer: React.FC<EditorialProps> = ({ templateId, params, mediaSrc }) => {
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
            <div style={{ color: '#F87171', fontSize: 24, fontWeight: 900, letterSpacing: 3, marginBottom: 18 }}>D01 • B-ROLL</div>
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
            <div style={{ color: '#991B1B', fontSize: 22, fontWeight: 900, letterSpacing: 2, marginBottom: 16 }}>D02 • {source}</div>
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
            <div style={{ color: '#F87171', fontSize: 22, fontWeight: 900, letterSpacing: 3, marginBottom: 18 }}>D05 • WORD LOCK</div>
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
              <div style={{ color: '#F87171', fontSize: 22, fontWeight: 900, letterSpacing: 3, margin: '12px 0' }}>D06 • MAP PIN</div>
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
              CHAPTER {no}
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
          extrapolateRight: 'clamp',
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
    const zoom = interpolate(frame, [0, Math.max(1, fps * 8)], [1, 1.08], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const headline = str(params.title, str(params.headline, str(params.word, 'ডকুমেন্টারি')));
    const subtext = str(params.sub, str(params.subtext, str(params.description, '')));
    const badge = str(params.badge, `${templateId} • DOCUMENTARY`);
    const extra = str(params.extra, str(params.place, str(params.label, '')));
    return (
      <AbsoluteFill style={{ backgroundColor: '#050807', overflow: 'hidden', fontFamily: '"Hind Siliguri", "Noto Sans Bengali", sans-serif' }}>
        {isVideo ? (
          <OffthreadVideo
            src={staticFile(mediaSrc)}
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <Img
            src={staticFile(mediaSrc)}
            style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${zoom})` }}
          />
        )}
        <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.12) 34%, rgba(0,0,0,0.84) 100%)' }} />
        <div style={{ position: 'absolute', left: isVertical ? 46 : 76, right: isVertical ? 46 : 76, bottom: isVertical ? 190 : 100, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 16 }}>
          <div style={{ display: 'inline-block', backgroundColor: '#D92323', color: '#FFFFFF', padding: '8px 18px', fontSize: isVertical ? 23 : 20, fontWeight: 900, letterSpacing: 1, borderRadius: 4, boxShadow: '0 4px 18px rgba(0,0,0,.4)' }}>{badge}</div>
          <div style={{ color: '#FFFFFF', fontSize: isVertical ? 64 : 68, lineHeight: 1.2, fontWeight: 900, textShadow: '0 4px 18px rgba(0,0,0,.85)', maxWidth: '100%', wordBreak: 'break-word' }}>{headline}</div>
          {subtext && <div style={{ color: '#F1F5F9', fontSize: isVertical ? 34 : 32, lineHeight: 1.35, fontWeight: 700, textShadow: '0 3px 12px rgba(0,0,0,.9)' }}>{subtext}</div>}
          {extra && <div style={{ display: 'inline-block', marginTop: 4, backgroundColor: 'rgba(217,249,26,.96)', color: '#102017', padding: '8px 16px', fontSize: isVertical ? 25 : 22, fontWeight: 900, borderRadius: 3 }}>{extra}</div>}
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
