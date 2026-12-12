import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/*
 * The colours the app draws text and marks with, read from the stylesheet itself, so that a change
 * to a token that makes a pair unreadable fails here. WCAG 2.x: 4.5 for text, 3 for a mark that is
 * the only sign of something (1.4.11).
 */
const css = readFileSync(resolve(__dirname, '../../src/index.css'), 'utf8');

function token(name: string): string {
  const found = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!found) throw new Error(`--color-${name} is not in index.css`);
  return found[1]!;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter! + 0.05) / (darker! + 0.05);
}

describe('colour contrast of the stylesheet tokens', () => {
  it.each(['paper', 'cream', 'buff'])(
    'danger red (sindoor) text is readable on %s: at least 4.5 to 1',
    (surface) => {
      // The search bar sits on buff, and its field errors are in this red (they were 4.46 there).
      expect(ratio(token('sindoor'), token(surface))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(['paper', 'cream', 'buff'])('body text (ink) is readable on %s', (surface) => {
    expect(ratio(token('ink'), token(surface))).toBeGreaterThanOrEqual(7);
  });

  it('the mark for the current page in the navigation is visible against the page: at least 3 to 1', () => {
    // It was turmeric on paper, 1.71 to 1; the underline is ink now.
    expect(ratio(token('ink'), token('paper'))).toBeGreaterThanOrEqual(3);
  });
});
