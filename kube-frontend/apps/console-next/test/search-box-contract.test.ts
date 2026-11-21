import { readFileSync, readdirSync } from 'node:fs';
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
        if (!element.includes('clearLabel')) offenders.push(`${file.path}: ${element.split('\n')[0]?.trim() ?? ''}`);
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
        if (!element.includes('clearAiId')) offenders.push(`${file.path}: ${element.split('\n')[0]?.trim() ?? ''}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('finds the call sites it is meant to check', () => {
    // Guards the guard: a scanner that matches nothing always passes.
    const total = sources().reduce((sum, file) => sum + searchElements(file.text).length, 0);
    expect(total).toBeGreaterThanOrEqual(5);
  });

  it('gives a ResourceList search a clear button even when the host passes no label', () => {
    /*
     * The list hosts declare `schema.search` and `ResourceList` renders the
     * `InputSearch` — so the per-call-site scan above cannot see them. 38 of 45 hosts
     * passed no `clearSearch`, which is why the node detail's pod and event tabs had no
     * clear button while the page-level search boxes did.
     *
     * The fix is a default inside `ResourceList`, not 38 strings: the prop's absence is
     * invisible in a screenshot, so a host will keep forgetting it.
     */
    const list = readFileSync(
      join(__dirname, '..', '..', '..', '..', 'packages', 'ai-kit', 'src', 'schema', 'ResourceList.tsx'),
      'utf8',
    );
    /*
     * Asserted on the file, not on one element: the file holds two `InputSearch`
     * renders (the filter popover's and the list's own) and picking the right one by
     * shape is brittle. The default is a single occurrence in the source, so its
     * presence is the fact that matters.
     */
    expect(list).toContain("schema.labels?.clearSearch ?? '清除搜索'");
    // And it must be on the search render that also derives the clear handle.
    const search = list.slice(list.indexOf("schema.labels?.clearSearch ?? '清除搜索'"));
    expect(search.slice(0, 600)).toContain('clearAiId');
  });

  it('puts the translated clear label where every list host picks it up', () => {
    /*
     * The `ResourceList` default above is the last resort, not the translation: ai-kit
     * has no i18n, so its wording does not follow the language switcher. The hosts that
     * spread `filterLabels` get the translated string, and they are the majority — so
     * the shared object is where the label has to live. Same reasoning as `clearFilters`
     * right next to it, which was hoisted here after only three pages wired it.
     */
    const refresh = readFileSync(
      join(__dirname, '..', 'src', 'components', 'resource', 'useListRefresh.ts'),
      'utf8',
    );
    expect(refresh).toContain('clearSearch: string');
    expect(refresh).toContain("clearSearch: t('common.clearSearch')");
  });

  it('leaves no list host without a clear label', () => {
    /*
     * The sweep that found the node detail's tabs found 37 more hosts in the same
     * state. Two shared sources now cover them (`filterLabels` and the `ResourceList`
     * default); this assertion is what stops a new page from quietly landing outside
     * both. Router `search:` objects are not list schemas and are excluded by shape.
     */
    const offenders: string[] = [];
    const root = join(__dirname, '..', 'src');
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) { walk(path); continue; }
        if (!entry.name.endsWith('.tsx') || entry.name.includes('.test.')) continue;
        const text = readFileSync(path, 'utf8');
        if (!text.includes('search: {')) continue;
        if (text.includes('search: { redirect') || text.includes('search: { tab')) continue;
        if (text.includes('clearSearch') || text.includes('filterLabels')) continue;
        offenders.push(path.slice(root.length + 1));
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
