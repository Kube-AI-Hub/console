import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Nothing inside a `Tooltip` may name a foreground colour.
 *
 * `Tooltip` paints `bg-ai-fg` with `text-ai-bg` — an inverted panel. Content that sets
 * `text-ai-fg` is foreground ink on a foreground background: invisible, not just
 * low-contrast. This has shipped twice; the second time was this app's node list, where
 * the taint list inside the cordon tooltip used `text-ai-fg` and `text-ai-fg-muted`.
 *
 * `ai-kit` fixes it structurally — the panel re-points the foreground tokens on its own
 * content — and `packages/ai-kit/test/tooltip-contrast.test.tsx` asserts both the remap
 * and a scan of the library's own call sites. This file is the same scan for the app,
 * because that is where the second mistake was made.
 */

const SRC = join(__dirname, '..', 'src');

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

/** The JSX expression passed to `content=`, up to its matching brace. */
function tooltipContents(text: string): string[] {
  const found: string[] = [];
  let index = text.indexOf('<Tooltip');
  while (index >= 0) {
    const contentAt = text.indexOf('content=', index);
    const tagEnd = text.indexOf('>', index);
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

/**
 * The content with its comments removed.
 *
 * A comment explaining *why* a foreground token is wrong necessarily names the token,
 * and scanning raw text would fail on the explanation rather than on the code.
 */
function withoutComments(content: string): string {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

describe('tooltip palette in the app', () => {
  it('finds the tooltips it is meant to check', () => {
    // Guards the guard: a scanner that matches nothing always passes.
    const total = sources().reduce((sum, file) => sum + tooltipContents(file.text).length, 0);
    expect(total).toBeGreaterThanOrEqual(8);
  });

  it('never names a foreground colour inside a tooltip', () => {
    // `text-ai-bg` is the panel's own ink and is fine; every `text-ai-fg*` is not.
    const offenders: string[] = [];
    for (const file of sources()) {
      for (const content of tooltipContents(file.text)) {
        const bad = withoutComments(content).match(/\btext-ai-fg(?:-\w+)?\b/g);
        if (bad) offenders.push(`${file.path}: ${[...new Set(bad)].join(', ')}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
