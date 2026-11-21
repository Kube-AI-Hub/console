import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every search box is `InputSearch`, and every one of them can be cleared.
 *
 * `InputSearch` only renders its clear button when `clearLabel` is passed — a search
 * box without it looks complete but strands the reader with a query they must
 * backspace out. Three call sites had shipped that way (the app store, the installed-app
 * picker, the rule search), which is invisible in a screenshot and easy to repeat the
 * next time someone adds a search field.
 *
 * The check is a source scan rather than a render test because the failure is "a prop
 * is missing on one of N call sites": rendering each page to notice would need a
 * harness per page, and a new page would still slip through until someone wrote one.
 */
const SRC = join(__dirname, '..', 'src');

/** Every `.tsx` under `src`, excluding tests. */
function sources(): Array<{ path: string; text: string }> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { readdirSync, statSync } = require('node:fs') as typeof import('node:fs');
  const out: Array<{ path: string; text: string }> = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith('.tsx') && !entry.includes('.test.')) {
        out.push({ path: full.slice(SRC.length + 1), text: readFileSync(full, 'utf8') });
      }
    }
  };
  walk(SRC);
  return out;
}

/**
 * The `<InputSearch …>` elements in one file, as their own source text.
 *
 * Balanced-brace scan from `<InputSearch` to the closing `/>`, so a call site's props
 * are read as a unit — a fixed line window would run into the next element.
 */
function searchElements(text: string): string[] {
  const elements: string[] = [];
  let index = text.indexOf('<InputSearch');
  while (index >= 0) {
    let depth = 0;
    let end = index;
    for (let cursor = index; cursor < text.length; cursor += 1) {
      const char = text[cursor];
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      else if (char === '>' && depth === 0 && text[cursor - 1] === '/') { end = cursor + 1; break; }
    }
    elements.push(text.slice(index, end));
    index = text.indexOf('<InputSearch', end);
  }
  return elements;
}

describe('search boxes', () => {
  it('are all the shared InputSearch component', () => {
    // A plain `<Input>` with a search placeholder has no clear affordance at all.
    const offenders = sources()
      .filter((file) => /<Input\b[^>]*\bplaceholder=\{[^}]*(search|Search|搜索)/.test(file.text))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it('all pass a clearLabel so the clear button renders', () => {
    const offenders: string[] = [];
    for (const file of sources()) {
      for (const element of searchElements(file.text)) {
        if (!element.includes('clearLabel')) offenders.push(`${file.path}: ${element.split('\n')[0].trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('all pass a stable handle for the clear button', () => {
    // The button is the only way to verify "clear works" from a browser test; without
    // a handle the assertion has to guess at a role and an accessible name.
    const offenders: string[] = [];
    for (const file of sources()) {
      for (const element of searchElements(file.text)) {
        if (!element.includes('clearAiId')) offenders.push(`${file.path}: ${element.split('\n')[0].trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('finds the call sites it is meant to check', () => {
    // Guards the guard: a scanner that matches nothing always passes.
    const total = sources().reduce((sum, file) => sum + searchElements(file.text).length, 0);
    expect(total).toBeGreaterThanOrEqual(5);
  });
});
