import { useId } from 'react';
import { PATTERN_TILES, type PatternKind } from './patterns';

interface BlockPrintProps {
  kind: PatternKind;
  className?: string;
}

/**
 * A block-printed pattern that fills its parent. It is printed twice: once in `--print-1`
 * and once, shifted a hair and in `--print-2`, like a second block that did not quite line
 * up. Both colours come from CSS variables, so the parent decides the dyes.
 */
export function BlockPrint({ kind, className }: BlockPrintProps) {
  const id = useId();
  const tile = PATTERN_TILES[kind];
  const first = `${id}-a`;
  const second = `${id}-b`;

  const pattern = (patternId: string, colour: string) => (
    <pattern
      id={patternId}
      width={tile.width}
      height={tile.height}
      patternUnits="userSpaceOnUse"
      style={{ color: colour }}
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        {tile.shapes}
      </g>
    </pattern>
  );

  return (
    <svg aria-hidden="true" focusable="false" className={className}>
      <defs>
        {pattern(first, 'var(--print-1)')}
        {pattern(second, 'var(--print-2)')}
      </defs>
      <rect width="100%" height="100%" fill={`url(#${second})`} transform="translate(3 2.5)" />
      <rect width="100%" height="100%" fill={`url(#${first})`} />
    </svg>
  );
}
