import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { ParamValue } from '../../parser/types';
import { parseListItem } from '../../parser/loomParser';
import { DynamicIcon } from './IconResolver';
import { PaperCard, PosterWall, RichHeadline, RubberStamp } from './PosterPrimitives';

interface TemplateProps {
  templateId: string;
  params: Record<string, ParamValue>;
}

const str = (v: ParamValue | undefined, fallback = ''): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback;

const num = (v: ParamValue | undefined, fallback = 0): number =>
  typeof v === 'number' ? v : Number(v) || fallback;

const list = (v: ParamValue | undefined): string[] =>
  Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];

export const PosterSceneRenderer: React.FC<TemplateProps> = ({ templateId, params }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const titleSize = isVertical ? 62 : 70;

  const centerStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: isVertical ? 170 : 110,
  };

  const renderContent = () => {
    switch (templateId) {
      case 'X402': {
        const no = str(params.no, '01');
        const title = str(params.title, 'অধ্যায়');
        const sub = str(params.sub);
        return (
          <PaperCard rotate={1.4}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, justifyContent: 'center' }}>
              <div
                style={{
                  backgroundColor: '#111111',
                  color: '#FACC15',
                  fontSize: 56,
                  fontWeight: 900,
                  padding: '8px 24px',
                  transform: 'rotate(-3deg)',
                }}
              >
                #{no}
              </div>
              <RichHeadline text={title} size={titleSize - 6} align="left" />
            </div>
            {sub && (
              <div style={{ marginTop: 20, fontSize: 32, fontWeight: 700, textAlign: 'center', color: '#444' }}>
                {sub}
              </div>
            )}
          </PaperCard>
        );
      }

      case 'X408': {
        const title = str(params.title, 'আসল সত্য');
        const cover = str(params.cover, 'গোপন তথ্য');
        const reveal = interpolate(frame, [8, 26], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.22, 1, 0.36, 1) });
        return (
          <PaperCard rotate={-1.2}>
            <div
              style={{
                display: 'inline-block',
                backgroundColor: '#111111',
                color: '#FACC15',
                padding: '6px 18px',
                fontSize: 28,
                fontWeight: 800,
                marginBottom: 18,
              }}
            >
              {cover}
            </div>
            <div style={{ opacity: reveal, transform: `translateY(${(1 - reveal) * 24}px)` }}>
              <RichHeadline text={title} size={titleSize} align="left" />
            </div>
          </PaperCard>
        );
      }

      case 'X415': {
        const kicker = str(params.kicker, 'প্রশ্ন');
        const title = str(params.title, 'কেন এমন হয়?');
        return (
          <PaperCard rotate={1.8} bg="#FEF08A">
            <div style={{ textAlign: 'center', fontSize: 30, fontWeight: 800, color: '#B91C1C', marginBottom: 12 }}>
              ? {kicker} ?
            </div>
            <RichHeadline text={title} size={titleSize} highlightBg="#111111" highlightColor="#FACC15" />
          </PaperCard>
        );
      }

      case 'X421':
      case 'X433': {
        const value = str(params.value, '100');
        const label = str(params.label);
        const sub = str(params.sub);
        const isMoney = templateId === 'X433';
        const pop = spring({ frame, fps, config: { damping: 11, stiffness: 180 } });
        return (
          <PaperCard rotate={-1.6}>
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontSize: isVertical ? 116 : 132,
                  fontWeight: 900,
                  color: isMoney ? '#15803D' : '#DC2626',
                  lineHeight: 1.05,
                  transform: `scale(${interpolate(pop, [0, 1], [0.6, 1])})`,
                }}
              >
                {value}
              </div>
              {label && <div style={{ marginTop: 18, fontSize: 40, fontWeight: 800 }}>{label}</div>}
              {sub && (
                <div
                  style={{
                    display: 'inline-block',
                    marginTop: 14,
                    backgroundColor: '#111111',
                    color: '#FACC15',
                    padding: '6px 18px',
                    fontSize: 28,
                    fontWeight: 700,
                  }}
                >
                  {sub}
                </div>
              )}
            </div>
          </PaperCard>
        );
      }

      case 'X427': {
        const target = Math.min(100, Math.max(0, num(params.value, 70)));
        const label = str(params.label);
        const progress = interpolate(frame, [4, 34], [0, target], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp', easing: Easing.bezier(0.22, 1, 0.36, 1),
        });
        return (
          <PaperCard rotate={1.2}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 118, fontWeight: 900, color: '#DC2626', lineHeight: 1 }}>
                {Math.round(progress)}%
              </div>
              <div
                style={{
                  width: '100%',
                  height: 36,
                  backgroundColor: '#E5DFCE',
                  border: '4px solid #111111',
                  marginTop: 22,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${progress}%`,
                    height: '100%',
                    backgroundColor: '#DC2626',
                  }}
                />
              </div>
              {label && <div style={{ marginTop: 22, fontSize: 38, fontWeight: 800 }}>{label}</div>}
            </div>
          </PaperCard>
        );
      }

      case 'X448': {
        const title = str(params.title);
        const items = list(params.items).map(parseListItem);
        return (
          <PaperCard rotate={-1.1}>
            {title && (
              <div style={{ marginBottom: 28 }}>
                <RichHeadline text={title} size={50} align="left" />
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {items.map((item, idx) => {
                const startF =
                  item.atSec !== undefined ? Math.round(item.atSec * fps) : idx * 14;
                const sp = spring({
                  frame: Math.max(0, frame - startF),
                  fps,
                  config: { damping: 14, stiffness: 170 },
                });
                const visible = frame >= startF;
                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 20,
                      backgroundColor: '#FFFFFF',
                      border: '4px solid #111111',
                      boxShadow: '6px 6px 0 #111111',
                      padding: '16px 22px',
                      opacity: visible ? sp : 0,
                      transform: `translateX(${interpolate(sp, [0, 1], [-36, 0])}px)`,
                    }}
                  >
                    <div
                      style={{
                        width: 58,
                        height: 58,
                        backgroundColor: '#FACC15',
                        border: '3px solid #111111',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <DynamicIcon name={item.icon} size={34} />
                    </div>
                    <div style={{ fontSize: 38, fontWeight: 800 }}>{item.label}</div>
                  </div>
                );
              })}
            </div>
          </PaperCard>
        );
      }

      case 'X451':
      case 'X452': {
        const isWrongRight = templateId === 'X451';
        const leftText = isWrongRight ? str(params.wrong) : str(params.before);
        const rightText = isWrongRight ? str(params.right) : str(params.after);
        const leftTag = isWrongRight ? 'ভুল' : 'আগে';
        const rightTag = isWrongRight ? 'সঠিক' : 'পরে';
        const rightPop = spring({ frame: Math.max(0, frame - 14), fps, config: { damping: 14 } });

        return (
          <div
            style={{
              display: 'flex',
              flexDirection: isVertical ? 'column' : 'row',
              gap: 26,
              width: '88%',
              maxWidth: 920,
            }}
          >
            <PaperCard rotate={-2} bg="#FEE2E2">
              <div style={{ fontSize: 28, fontWeight: 900, color: '#B91C1C', marginBottom: 10 }}>
                ✕ {leftTag}
              </div>
              <div style={{ fontSize: 48, fontWeight: 900 }}>{leftText}</div>
            </PaperCard>
            <div style={{ opacity: rightPop, transform: `scale(${interpolate(rightPop, [0, 1], [0.88, 1])})`, width: '100%' }}>
              <PaperCard rotate={2} bg="#DCFCE7" delay={12}>
                <div style={{ fontSize: 28, fontWeight: 900, color: '#15803D', marginBottom: 10 }}>
                  ✓ {rightTag}
                </div>
                <div style={{ fontSize: 48, fontWeight: 900 }}>{rightText}</div>
              </PaperCard>
            </div>
          </div>
        );
      }

      case 'X481':
      case 'X496': {
        const iconName = str(params.icon, 'lightbulb');
        const mainText = templateId === 'X481' ? str(params.label) : str(params.title);
        const subText = templateId === 'X481' ? str(params.sub) : str(params.label, 'টিপস');
        return (
          <PaperCard rotate={1.3} bg={templateId === 'X496' ? '#FEF9C3' : '#F6F0DF'}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
              {subText && (
                <div
                  style={{
                    backgroundColor: '#111111',
                    color: '#FACC15',
                    padding: '6px 20px',
                    fontSize: 28,
                    fontWeight: 800,
                  }}
                >
                  {subText}
                </div>
              )}
              <div
                style={{
                  width: 120,
                  height: 120,
                  backgroundColor: '#DC2626',
                  border: '5px solid #111111',
                  boxShadow: '8px 8px 0 #111111',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: 'rotate(-4deg)',
                }}
              >
                <DynamicIcon name={iconName} size={64} color="#FFFFFF" />
              </div>
              <RichHeadline text={mainText} size={titleSize - 4} />
            </div>
          </PaperCard>
        );
      }

      case 'X498':
      case 'X500': {
        const title = str(params.title, 'ধন্যবাদ!');
        const button = str(params.button);
        const sub = str(params.sub);
        const stamp = str(params.stamp);
        return (
          <PaperCard rotate={-1}>
            <div style={{ textAlign: 'center' }}>
              <RichHeadline text={title} size={titleSize - 2} />
              {sub && <div style={{ marginTop: 16, fontSize: 34, fontWeight: 700 }}>{sub}</div>}
              {button && (
                <div
                  style={{
                    display: 'inline-block',
                    marginTop: 28,
                    backgroundColor: '#DC2626',
                    color: '#FFFFFF',
                    border: '4px solid #111111',
                    boxShadow: '7px 7px 0 #111111',
                    padding: '14px 36px',
                    fontSize: 38,
                    fontWeight: 900,
                  }}
                >
                  {button}
                </div>
              )}
              {stamp && <RubberStamp text={stamp} />}
            </div>
          </PaperCard>
        );
      }

      case 'X401':
      default: {
        const kicker = str(params.kicker);
        const title = str(params.title, str(params.label, 'শিরোনাম'));
        const stamp = str(params.stamp);
        return (
          <PaperCard rotate={-1.5}>
            <div style={{ textAlign: 'center' }}>
              {kicker && (
                <div
                  style={{
                    display: 'inline-block',
                    backgroundColor: '#111111',
                    color: '#FACC15',
                    padding: '6px 22px',
                    fontSize: 30,
                    fontWeight: 800,
                    marginBottom: 20,
                  }}
                >
                  {kicker}
                </div>
              )}
              <RichHeadline text={title} size={titleSize} />
              {stamp && <RubberStamp text={stamp} />}
            </div>
          </PaperCard>
        );
      }
    }
  };

  return (
    <PosterWall>
      <div style={centerStyle}>{renderContent()}</div>
    </PosterWall>
  );
};
