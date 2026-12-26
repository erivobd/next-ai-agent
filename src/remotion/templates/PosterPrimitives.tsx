import React from 'react';
import { Easing, AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { parseRichText } from '../../parser/loomParser';

export const PosterWall: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <AbsoluteFill
      style={{
        background:
          'radial-gradient(circle at 30% 25%, #B91C1C 0%, #8B1111 55%, #560909 100%)',
        fontFamily: '"Hind Siliguri", "Noto Sans Bengali", sans-serif',
        overflow: 'hidden',
      }}
    >
      {/* Subtle halftone dot texture */}
      <AbsoluteFill
        style={{
          backgroundImage:
            'radial-gradient(rgba(0,0,0,0.22) 1.5px, transparent 1.5px)',
          backgroundSize: '18px 18px',
          opacity: 0.45,
          pointerEvents: 'none',
        }}
      />
      {/* Vignette */}
      <AbsoluteFill
        style={{
          boxShadow: 'inset 0 0 180px rgba(0,0,0,0.65)',
          pointerEvents: 'none',
        }}
      />
      {children}
    </AbsoluteFill>
  );
};

export const PaperCard: React.FC<{
  children: React.ReactNode;
  rotate?: number;
  delay?: number;
  maxWidth?: number;
  bg?: string;
}> = ({ children, rotate = -1.5, delay = 0, maxWidth = 860, bg = '#F6F0DF' }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame: Math.max(0, frame - delay),
    fps,
    config: { damping: 14, stiffness: 160, mass: 0.7 },
  });

  const scale = interpolate(enter, [0, 1], [0.84, 1]);
  const translateY = interpolate(enter, [0, 1], [48, 0]);
  const opacity = interpolate(enter, [0, 0.3], [0, 1], { extrapolateRight: 'clamp', easing: Easing.bezier(0.22, 1, 0.36, 1) });

  return (
    <div
      style={{
        position: 'relative',
        width: '88%',
        maxWidth,
        backgroundColor: bg,
        color: '#121212',
        padding: '44px 48px',
        border: '5px solid #121212',
        boxShadow: '14px 14px 0px rgba(12, 12, 12, 0.92)',
        transform: `translateY(${translateY}px) scale(${scale}) rotate(${rotate}deg)`,
        opacity,
      }}
    >
      {/* Top masking tape strips */}
      <div
        style={{
          position: 'absolute',
          top: -20,
          left: 44,
          width: 110,
          height: 34,
          backgroundColor: 'rgba(250, 204, 21, 0.88)',
          border: '2px solid rgba(18,18,18,0.25)',
          transform: 'rotate(-7deg)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: -18,
          right: 44,
          width: 110,
          height: 34,
          backgroundColor: 'rgba(250, 204, 21, 0.88)',
          border: '2px solid rgba(18,18,18,0.25)',
          transform: 'rotate(6deg)',
        }}
      />
      {children}
    </div>
  );
};

export const RichHeadline: React.FC<{
  text: string;
  size?: number;
  align?: 'left' | 'center';
  highlightBg?: string;
  highlightColor?: string;
}> = ({
  text,
  size = 64,
  align = 'center',
  highlightBg = '#DC2626',
  highlightColor = '#FFFFFF',
}) => {
  const segments = parseRichText(text);
  return (
    <div
      style={{
        fontSize: size,
        fontWeight: 900,
        lineHeight: 1.22,
        textAlign: align,
        color: '#111111',
        wordBreak: 'break-word',
      }}
    >
      {segments.map((seg, i) =>
        seg.highlight ? (
          <span
            key={i}
            style={{
              backgroundColor: highlightBg,
              color: highlightColor,
              padding: '2px 14px',
              margin: '0 4px',
              display: 'inline-block',
              transform: 'rotate(-1.5deg)',
              border: '3px solid #111111',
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

export const RubberStamp: React.FC<{ text: string; delay?: number }> = ({
  text,
  delay = 10,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const slam = spring({
    frame: Math.max(0, frame - delay),
    fps,
    config: { damping: 12, stiffness: 220, mass: 0.6 },
  });
  const scale = interpolate(slam, [0, 1], [2.1, 1]);
  const opacity = interpolate(slam, [0, 0.25], [0, 1], { extrapolateRight: 'clamp', easing: Easing.bezier(0.22, 1, 0.36, 1) });

  return (
    <div
      style={{
        display: 'inline-block',
        marginTop: 22,
        padding: '8px 22px',
        border: '5px solid #B91C1C',
        color: '#B91C1C',
        fontWeight: 900,
        fontSize: 30,
        letterSpacing: 1,
        transform: `scale(${scale}) rotate(-6deg)`,
        opacity,
        backgroundColor: 'rgba(246, 240, 223, 0.75)',
      }}
    >
      {text}
    </div>
  );
};
