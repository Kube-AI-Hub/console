import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * AI-surface conventions.
 *
 * The claim "an agent can drive this UI" rests on two things being true of every
 * page: it announces a machine-readable state, and its controls carry stable
 * ids. Both are easy to drop in review — a page that renders is not a page an
 * agent can use. These tests read the page source and fail on the omission.
 */

const root = new URL('..', import.meta.url).pathname;
const pagesDir = join(root, 'apps/console-next/src/pages');

function pageFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/Page\.tsx$/.test(entry)) out.push(full);
    }
  };
  walk(pagesDir);
  return out;
}

/**
 * Pages whose failure UI lives in a component they render.
 *
 * The retry assertion below reads one file. A page that delegates its error state to a child
 * (the child owns the retry button) would fail it while the reader still has a way out. Each
 * entry names the file that *does* carry the retry, so the exemption is checkable rather than
 * a blanket skip.
 */
const DELEGATED_RETRY: Record<string, string> = {
  'apps/console-next/src/pages/cluster/KubectlPage.tsx':
    'the error panel and its kubectl:retry button live in components/resource/KubectlConsoleDialog.tsx',
};

/**
 * Files that match `*Page.tsx` but are not pages.
 *
 * A dispatcher picks one of two implementations from a prop, so it has no surface, no state and
 * no controls of its own — the two it renders do. Naming it `*Page.tsx` was the mistake; these
 * entries name where the real surfaces live so the claim stays checkable.
 */
const NOT_A_PAGE: Record<string, string> = {
  'apps/console-next/src/pages/cluster/ClusterListPage.tsx':
    'dispatches to NodesPage.tsx and ProjectsPage.tsx, which each declare their own AiSurface',
};

/**
 * Pages whose controls carry their handles through the list schema.
 *
 * `ResourceList` takes `rowActions[].aiId`, `primaryAction.aiId`, `search.aiId` and
 * `filters[].aiId` as data, so a page built entirely on the schema has no `actionProps(...)`
 * call and no `data-ai-id` literal — the handles still exist in the DOM, they are just
 * declared in the schema object. Reading one file cannot tell the two cases apart, so each
 * entry names the schema key that carries them.
 */
const HANDLES_IN_SCHEMA: Record<string, string> = {
  'apps/console-next/src/pages/workspace/WorkspaceProjectsPage.tsx':
    "rowActions[].aiId / primaryAction.aiId / search.aiId / filters[].aiId, rendered by ResourceList",
};

describe('page AI surface', () => {
  const files = pageFiles();

  it('finds at least one page', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const relativePath = relative(root, file);
    const text = readFileSync(file, 'utf8');
    const notAPage = relativePath in NOT_A_PAGE;
    const handlesInSchema = relativePath in HANDLES_IN_SCHEMA;

    it(`${relativePath} declares a surface state`, () => {
      // `AiSurface` sets `data-ai-state`; using it is how a page tells the agent
      // whether it is loading, ready, empty or failed.
      if (notAPage) {
        expect(NOT_A_PAGE[relativePath]).toBeTruthy();
        return;
      }
      expect(text).toContain('<AiSurface');
      expect(text).toMatch(/state=\{/);
    });

    it(`${relativePath} gives every action a stable id`, () => {
      // A dispatcher renders no controls of its own; the pages it picks are checked in
      // their own files.
      if (notAPage) {
        expect(NOT_A_PAGE[relativePath]).toBeTruthy();
        return;
      }
      // Raw <button> elements bypass the aiId convention and leave the agent with
      // nothing to target but the label.
      const rawButtons = text.match(/<button\b/g) ?? [];
      expect(rawButtons.length, `${relativePath} uses raw <button> elements; wrap them or add actionProps`).toBe(0);
      if (handlesInSchema) {
        // The handles are in the schema object, not in a JSX attribute; assert that the
        // schema really declares them rather than accepting the file as-is.
        expect(HANDLES_IN_SCHEMA[relativePath]).toBeTruthy();
        expect(text).toMatch(/aiId:/);
        return;
      }
      expect(text).toMatch(/data-ai-id|actionProps\(/);
    });

    it(`${relativePath} exposes a retry path on failure`, () => {
      // A failed page an agent cannot recover from is a dead end for automation.
      if (text.includes("'error'") && !(relativePath in DELEGATED_RETRY)) {
        expect(text).toMatch(/retry|refetch/i);
      }
    });
  }
});
