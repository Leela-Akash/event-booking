import type { ReactNode } from 'react';

/** The six block-print motifs. One is assigned to each event category. */
export type PatternKind = 'buta' | 'kolam' | 'bagru' | 'jaal' | 'surya' | 'lotus';

interface Tile {
  width: number;
  height: number;
  shapes: ReactNode;
}

const deg = (n: number) => (n * Math.PI) / 180;

/** Rays of the sun: short strokes around a centre. */
function rays(cx: number, cy: number, from: number, to: number, count: number): ReactNode {
  return Array.from({ length: count }, (_, i) => {
    const a = deg((360 / count) * i);
    return (
      <line
        key={i}
        x1={cx + Math.cos(a) * from}
        y1={cy + Math.sin(a) * from}
        x2={cx + Math.cos(a) * to}
        y2={cy + Math.sin(a) * to}
      />
    );
  });
}

/** Petals of a lotus: ellipses turned around a centre. */
function petals(cx: number, cy: number, count: number): ReactNode {
  return Array.from({ length: count }, (_, i) => (
    <ellipse
      key={i}
      cx={cx}
      cy={cy - 11}
      rx={4.2}
      ry={9}
      transform={`rotate(${(360 / count) * i} ${cx} ${cy})`}
    />
  ));
}

const corners = (w: number, h: number, r: number): ReactNode =>
  [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ].map(([x, y]) => (
    <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="currentColor" stroke="none" />
  ));

/** Tiles are drawn with `currentColor` strokes, so the pattern takes its ink from the page. */
export const PATTERN_TILES: Record<PatternKind, Tile> = {
  // Paisley: a teardrop with a smaller one and a seed inside.
  buta: {
    width: 44,
    height: 44,
    shapes: (
      <>
        <path d="M22 5 C34 15 34 30 22 39 C10 30 10 15 22 5Z" />
        <path d="M22 14 C28 19 28 27 22 31 C16 27 16 19 22 14Z" />
        <circle cx="22" cy="23" r="1.7" fill="currentColor" stroke="none" />
        {corners(44, 44, 1.5)}
      </>
    ),
  },
  // Kolam, the rice-flour floor drawing: nested diamonds around a dot lattice.
  kolam: {
    width: 40,
    height: 40,
    shapes: (
      <>
        <path d="M20 3 L37 20 L20 37 L3 20Z" />
        <path d="M20 11 L29 20 L20 29 L11 20Z" />
        <circle cx="20" cy="20" r="1.9" fill="currentColor" stroke="none" />
        {corners(40, 40, 1.6)}
      </>
    ),
  },
  // Bagru stripe: a zigzag row with dots, like a hand-stamped border.
  bagru: {
    width: 28,
    height: 22,
    shapes: (
      <>
        <path d="M0 10 L7 3 L14 10 L21 3 L28 10" />
        <path d="M0 17 L7 10 L14 17 L21 10 L28 17" />
        <circle cx="7" cy="19.5" r="1.3" fill="currentColor" stroke="none" />
        <circle cx="21" cy="19.5" r="1.3" fill="currentColor" stroke="none" />
      </>
    ),
  },
  // Jaal: overlapping scales, with a second ring in each, like a stage curtain.
  jaal: {
    width: 40,
    height: 40,
    shapes: (
      <>
        {[
          [0, 0],
          [40, 0],
          [0, 40],
          [40, 40],
          [20, 20],
        ].map(([x, y]) => (
          <g key={`${x}-${y}`}>
            <circle cx={x} cy={y} r="20" />
            <circle cx={x} cy={y} r="13" />
          </g>
        ))}
      </>
    ),
  },
  // Surya: the sun with a ring of rays.
  surya: {
    width: 48,
    height: 48,
    shapes: (
      <>
        <circle cx="24" cy="24" r="6" />
        <circle cx="24" cy="24" r="2" fill="currentColor" stroke="none" />
        {rays(24, 24, 10, 16, 16)}
        {corners(48, 48, 1.6)}
      </>
    ),
  },
  // Padma: an eight-petal lotus.
  lotus: {
    width: 48,
    height: 48,
    shapes: (
      <>
        {petals(24, 24, 8)}
        <circle cx="24" cy="24" r="2.2" fill="currentColor" stroke="none" />
        {corners(48, 48, 1.5)}
      </>
    ),
  },
};
