import { memo } from 'react';
import type { Dot } from '../domain/stats';
import type { HabitIcon } from '../domain/types';
import { GLYPH_HEIGHT, GLYPHS } from './font';
import { ICON_BITMAPS } from './icons';

const circle = (x: number, y: number, r: number): string =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** Text drawn in dots. `size` is the cap height in CSS pixels. */
export const DotText = memo(function DotText({
  text,
  size = 21,
  className,
}: {
  text: string;
  size?: number;
  className?: string;
}) {
  let x = 0;
  let path = '';
  for (const char of text.toUpperCase()) {
    const glyph = GLYPHS[char];
    if (!glyph) continue;
    glyph.forEach((row, y) => {
      [...row].forEach((bit, column) => {
        if (bit === '1') path += circle(x + column + 0.5, y + 0.5, 0.47);
      });
    });
    x += (glyph[0]?.length ?? 0) + 1;
  }
  const width = Math.max(1, x - 1);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${GLYPH_HEIGHT}`}
      height={size}
      width={(size * width) / GLYPH_HEIGHT}
      role="img"
      aria-label={text}
      fill="currentColor"
    >
      <path d={path} />
    </svg>
  );
});

export const DotIcon = memo(function DotIcon({
  name,
  size = 24,
}: {
  name: HabitIcon;
  size?: number;
}) {
  const path = ICON_BITMAPS[name]
    .flatMap((row, y) =>
      [...row].map((bit, x) => (bit === '#' ? circle(x + 0.5, y + 0.5, 0.48) : '')),
    )
    .join('');
  return (
    <svg viewBox="0 0 11 11" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d={path} />
    </svg>
  );
});

/** A repeat check-in makes the dot bigger. */
export const dotRadius = (count: number): number => (count >= 3 ? 4.9 : count === 2 ? 4.1 : 3.1);

export function DayDot({ dot, x = 5, y = 5 }: { dot: Dot; x?: number; y?: number }) {
  const { state, count, isToday } = dot;
  const small = state === 'ahead' || state === 'off';
  const radius = small ? 1.1 : state === 'done' ? dotRadius(count) : 3.1;
  return (
    <>
      <circle
        cx={x}
        cy={y}
        r={isToday ? Math.min(radius, 2.9) : radius}
        className={`dot dot-${state}`}
      />
      {isToday && <circle cx={x} cy={y} r={4.4} className="dot-today" />}
    </>
  );
}

/** Days laid out left to right, top to bottom. */
export function DotGrid({
  dots,
  columns,
  label,
  className = '',
}: {
  dots: Dot[];
  columns: number;
  label: string;
  className?: string;
}) {
  const rows = Math.max(1, Math.ceil(dots.length / columns));
  return (
    <svg
      className={`dot-grid ${className}`}
      viewBox={`0 0 ${columns * 10} ${rows * 10}`}
      role="img"
      aria-label={label}
    >
      {dots.map((dot, index) => (
        <DayDot
          key={dot.date}
          dot={dot}
          x={(index % columns) * 10 + 5}
          y={Math.floor(index / columns) * 10 + 5}
        />
      ))}
    </svg>
  );
}
