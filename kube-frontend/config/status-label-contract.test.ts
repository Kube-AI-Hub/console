import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * One label table for every status vocabulary, and no page prints a raw enum.
 *
 * Two halves, because the failure has two shapes.
 *
 * **A page forgets to call the helper.** The same pod state showed up as `running`
 * on the cluster pods list and 「运行中」 on the project list (guide pitfall 52). The
 * fix is one shared table (`lib/status.ts`), but a list that never calls it renders
 * happily — only an E2E notices, and only after the page is rebuilt.
 *
 * **A column calls the helper for its *name* and not its *value*.** This one is
 * quieter: `t('cluster.column.status')` translates the header while the cell is
 * `{row.status}`, so a table of Chinese headers carries one English word. It reached
 * production three times — `Bound` on a storage list, `active` on the RDMA ports,
 * `Normal` on the node events — and no existing guard catches it: the `t()` key
 * check only proves that keys which *are* used exist, TypeScript accepts any string
 * as a React child, and a screenshot review reads the header and moves on.
 *
 * Pages with their own status vocabularies (app-store install states, workspace
 * project phases) are deliberately not in the surface list: they do not share the
 * pod/workload enum.
 */

const root = new URL('..', import.meta.url).pathname;
const SRC = join(root, 'apps/console-next/src');

/** Surfaces that render a pod or workload status column. */
const STATUS_SURFACES = [
  'apps/console-next/src/pages/cluster/ClusterPodsPage.tsx',
  'apps/console-next/src/pages/cluster/ClusterWorkloadsPage.tsx',
  'apps/console-next/src/pages/app-workloads/WorkloadListPage.tsx',
  'apps/console-next/src/pages/app-workloads/WorkloadDetailPage.tsx',
];

/**
 * Field names that carry an API enum.
 *
 * Deliberately narrow: `name`, `alias` and `id` are data, not vocabulary, and
 * flagging them would make the check noisy enough to be ignored.
 */
const STATUS_FIELDS = ['status', 'state', 'phase', 'type'];

/**
 * `{row.status}`, `{ detail.state }`, `{(row as X).phase}` — a whole-expression field.
 *
 * A prop assignment (`status={row.status}`) matches the regex but is skipped in the
 * scan below: handing the value to `RuleStateCell` is the fix, not the bug.
 */
const RAW_STATUS = new RegExp(
  String.raw`\{\s*\(?\s*(?:row|detail|item|node|gpu|event|record|project|member|account|info|volume|pod|builder)\s*(?:as\s+[\w<>.\s]+)?\)?\s*\.\s*(?:${STATUS_FIELDS.join('|')})\s*\}`,
  'g',
);

/**
 * Files allowed to print a status verbatim.
 *
 * Empty today. Adding an entry needs a sentence here saying why the value is data
 * rather than vocabulary — the point of the list is that it stays short.
 */
const ALLOWED = new Set<string>([]);

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry);
      if (statSync(full).isDirectory()) {
        if (entry === 'node_modules' || entry === 'dist') continue;
        walk(full);
      } else if (entry.endsWith('.tsx')) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out;
}

describe('status labels come from the shared table', () => {
  it('every pod/workload status surface calls statusLabel', () => {
    const missing: string[] = [];
    for (const relative of STATUS_SURFACES) {
      const source = readFileSync(join(root, relative), 'utf8');
      if (!source.includes('statusLabel(')) missing.push(relative);
    }
    expect(missing, `这些页面渲染状态但没走共享文案表：${missing.join(', ')}`).toEqual([]);
  });

  it("the shared table covers the pod list's lowercase states", () => {
    // The client normalizes pod states to lowercase while the API spells phases capitalized;
    // a table with only `Running` silently returns `running` unchanged.
    const source = readFileSync(join(root, 'apps/console-next/src/lib/status.ts'), 'utf8');
    for (const state of ['running', 'waiting', 'completed', 'error']) {
      expect(source, `lib/status.ts 缺少小写状态 ${state}`).toContain(`${state}: '`);
    }
  });
});

describe('status fields are never rendered raw', () => {
  it('no column prints a status field without a label helper', () => {
    const offenders: string[] = [];
    for (const file of tsxFiles(SRC)) {
      const relative = file.slice(SRC.length + 1);
      if (ALLOWED.has(relative)) continue;
      const source = readFileSync(file, 'utf8');
      source.split('\n').forEach((line, index) => {
        // A comment explaining the rule should not trip it.
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        for (const match of line.matchAll(RAW_STATUS)) {
          const before = line.slice(0, match.index ?? 0);
          // `status={row.status}` hands the value to a component that labels it.
          if (/=\s*$/.test(before)) continue;
          // A template literal is a key or a sentence, not a cell.
          if (/`[^`]*$/.test(before)) continue;
          offenders.push(`${relative}:${index + 1}  ${match[0]}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it('still catches the shape it exists for', () => {
    // A guard that always passes is worse than none: prove the regex fires on the
    // three spellings that reached production.
    expect('<td>{row.status}</td>'.match(RAW_STATUS)).not.toBeNull();
    expect('<Badge>{event.type}</Badge>'.match(RAW_STATUS)).not.toBeNull();
    expect('<span>{(row as NodeSummary).state}</span>'.match(RAW_STATUS)).not.toBeNull();
    // And does not fire on a helper call, which is the fix.
    expect('<td>{statusLabel(t, row.status)}</td>'.match(RAW_STATUS)).toBeNull();
  });
});
