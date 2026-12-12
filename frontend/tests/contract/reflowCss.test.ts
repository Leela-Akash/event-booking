import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/*
 * WCAG 1.4.10 (reflow): at 320 CSS pixels wide (a 1280 pixel window at 400% zoom) the page must not
 * scroll sideways. jsdom does not lay anything out, so these read the rules themselves: the grid of
 * cards may never ask for a column wider than the space it has, and the two rows that put a price or
 * a total beside a control must be allowed to wrap.
 */
const css = readFileSync(resolve(__dirname, '../../src/styles/components.css'), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.[\]]/g, '\\$&');
  const found = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!found) throw new Error(`${selector} is not in components.css`);
  return found[1]!;
}

describe('the stylesheet reflows at 320 CSS pixels', () => {
  it('the grid of cards never asks for a column wider than its container', () => {
    // minmax(19rem, 1fr) is 304 pixels: wider than the 280 a phone-sized window leaves.
    expect(rule('.results')).toMatch(/minmax\(min\(19rem,\s*100%\),\s*1fr\)/);
  });

  it.each(['.poster__buy', '.dialog__choose'])(
    '%s lets its price or total and its control wrap onto two lines',
    (selector) => {
      expect(rule(selector)).toMatch(/flex-wrap:\s*wrap/);
    },
  );
});
