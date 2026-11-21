import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Tooltip } from '../src/primitives/Feedback';

/**
 * The tooltip panel is inverted, and nothing inside it may name a foreground colour.
 *
 * `Tooltip` paints `bg-ai-fg` with `text-ai-bg`: a light panel in the dark theme and a
 * dark one in the light themes. Content that sets its own `text-ai-fg` is therefore
 * foreground ink on a foreground background — invisible, not merely low-contrast.
 *
 * This has shipped twice. The first time it was written down in `MetricCard.tsx` as a
 * comment next to a wrapper that did nothing; the second time was the node list's taint
 * list. A comment is not a guard, so this file carries two:
 *
 *   1. `Tooltip` re-points the foreground tokens on its own content, so a child that
 *      asks for `text-ai-fg` still renders readable ink. That is the structural fix.
 *   2. A source scan fails on any `Tooltip content={...}` that names a foreground
 *      token, because relying on the remap alone would let a call site pick a colour
 *      the remap does not cover (`text-ai-accent`, say) and look right in one theme.
 */

const SRC = join(__dirname, '..', 'src');

/** Every `.tsx` under `src`, excluding tests and stories. */
function sources(): Array<{ path: string; text: string }> {
  const out: Array<{ path: string; text: string }> = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        walk(path);
        continue;
      }
      if (!entry.name.endsWith('.tsx') || entry.name.includes('.test.')) continue;
      out.push({ path: path.slice(SRC.length + 1), text: readFileSync(path, 'utf8') });
    }
  };
  walk(SRC);
  return out;
}

/**
 * The JSX expression passed to `content=`, up to its matching brace.
 *
 * A naive slice on `>` would stop at the first arrow function inside the content and
 * miss the colour that follows it.
 */
function tooltipContents(text: string): string[] {
  const found: string[] = [];
  let index = text.indexOf('<Tooltip');
  while (index >= 0) {
    const contentAt = text.indexOf('content=', index);
    const tagEnd = text.indexOf('>', index);
    // `content=` must belong to this element, not a nested one.
    if (contentAt >= 0 && (tagEnd < 0 || contentAt < tagEnd)) {
      const open = text.indexOf('{', contentAt);
      if (open >= 0) {
        let depth = 0;
        for (let cursor = open; cursor < text.length; cursor += 1) {
          const char = text[cursor];
          if (char === '{') depth += 1;
          else if (char === '}') {
            depth -= 1;
            if (depth === 0) {
              found.push(text.slice(open + 1, cursor));
              break;
            }
          }
        }
      }
    }
    index = text.indexOf('<Tooltip', index + 1);
  }
  return found;
}

describe('tooltip palette', () => {
  it('finds the tooltips it is meant to check', () => {
    // Guards the guard: a scanner that matches nothing always passes.
    const total = sources().reduce((sum, file) => sum + tooltipContents(file.text).length, 0);
    expect(total).toBeGreaterThanOrEqual(4);
  });

  it('never names a foreground colour inside a tooltip', () => {
    /*
     * `text-ai-bg` is the one foreground that is correct here — it is the panel's own
     * ink. Everything else (`text-ai-fg`, `-secondary`, `-muted`, `-faint`, and any
     * future foreground token) is the mistake this test exists to catch.
     */
    const offenders: string[] = [];
    for (const file of sources()) {
      for (const content of tooltipContents(file.text)) {
        const bad = content.match(/\btext-ai-fg(?:-\w+)?\b/g);
        if (bad) offenders.push(`${file.path}: ${[...new Set(bad)].join(', ')}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('re-points the foreground tokens on its own content', async () => {
    /*
     * The structural half: a child that ignores the rule above still has to be
     * readable. The panel sets `--ai-fg` to the page background, so `text-ai-fg`
     * resolves to the inverted ink rather than to itself.
     */
    render(
      <Tooltip content={<span data-testid="tip" className="text-ai-fg">内容</span>}>
        <button type="button">触发</button>
      </Tooltip>,
    );
    await userEvent.hover(screen.getByRole('button', { name: '触发' }));

    const tip = await screen.findByTestId('tip');
    // The token override lives on the wrapper, which is what makes the child readable.
    const wrapper = tip.parentElement!;
    expect(wrapper.style.getPropertyValue('--ai-fg')).toBe('var(--ai-bg)');
    expect(wrapper.style.getPropertyValue('--ai-fg-muted')).not.toBe('');
    // And the separator token, or a list of items reads as one block.
    expect(wrapper.style.getPropertyValue('--ai-line')).not.toBe('');
  });
});
