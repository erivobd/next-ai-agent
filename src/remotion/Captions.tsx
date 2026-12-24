import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import type { SrtWord } from '../parser/types';

export const Captions: React.FC<{ words: SrtWord[] }> = ({ words }) => {
  const frame = useCurrentFrame();
  const { fps, height, width } = useVideoConfig();
  const currentSec = frame / fps;
  const isVertical = height > width;

  if (!words.length) return null;

  const activeIdx = words.findIndex((w) => currentSec >= w.start && currentSec <= w.end + 0.12);
  if (activeIdx === -1) return null;

  const chunkSize = 4;
  const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
  const chunk = words.slice(chunkStart, chunkStart + chunkSize);

  return (
    <div
      style={{
        position: 'absolute',
        fontFamily: '"Hind Siliguri", "Noto Sans Bengali", sans-serif',
        bottom: isVertical ? 110 : 48,
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
        padding: '0 36px',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          backgroundColor: 'rgba(12, 12, 12, 0.9)',
          border: '3px solid #FACC15',
          padding: '12px 26px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 12,
          boxShadow: '6px 6px 0 rgba(0,0,0,0.6)',
        }}
      >
        {chunk.map((w) => {
          const isActive = w.index === activeIdx;
          return (
            <span
              key={w.index}
              style={{
                fontFamily: '"Hind Siliguri", "Noto Sans Bengali", sans-serif',
                fontSize: isVertical ? 44 : 38,
                lineHeight: 1.25,
                fontWeight: 900,
                color: isActive ? '#FACC15' : '#FFFFFF',
                transform: isActive ? 'scale(1.08)' : 'scale(1)',
                transition: 'transform 80ms ease',
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
