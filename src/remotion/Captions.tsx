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
        bottom: isVertical ? 235 : 145,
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
          backgroundColor: 'rgba(5, 8, 12, 0.62)',
          border: 'none',
          borderRadius: 999,
          padding: '8px 18px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 12,
          boxShadow: '0 3px 18px rgba(0,0,0,0.28)',
        }}
      >
        {chunk.map((w) => {
          const isActive = w.index === activeIdx;
          return (
            <span
              key={w.index}
              style={{
                fontFamily: '"Hind Siliguri", "Noto Sans Bengali", sans-serif',
                fontSize: isVertical ? 34 : 28,
                lineHeight: 1.25,
                fontWeight: 800,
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
