import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Migration evidence contract: a multi-write action must be recorded before it is migrated.
 *
 * The failure this exists for (2026-11-22, project list): the old console's
 * `project.assignworkspace` writes twice — `store.patch` for the workspace label, then
 * `userStore.create` for the administrator's RoleBinding. Only the first was read, so the
 * migrated action wrote the label and stopped. The project showed up under the tenant while
 * the named administrator held no role in it, and nothing errored.
 *
 * Reading the action's `onOk` and **counting the `await`s** is the check that would have
 * caught it. This test does that count mechanically for every legacy action and requires
 * the multi-write ones to be named in the migration docs.
 *
 * ## Why a ratchet rather than "all of them"
 *
 * There are eleven multi-write actions in the old console and only a handful of pages have
 * been migrated. Demanding that all eleven be documented would fail today for pages nobody
 * has touched, and a red gate that everyone knows is red teaches people to ignore it. So
 * the requirement is scoped: an action must be recorded **once its page is migrated**, and
 * `MIGRATED` below is the list of pages that have been. Adding a page to that set is a
 * deliberate act that comes with reading its action chains.
 *
 * The set only grows. Removing an entry means "this page was never really migrated", which
 * should be a decision someone writes down, not a way to silence the test.
 */
const root = new URL('..', import.meta.url).pathname;
const legacyActions = join(root, '../src/actions');

/**
 * Where an action chain may be recorded.
 *
 * The design docs count: a multi-write action's evidence belongs next to the decision that
 * explains its order and failure semantics (DEC-…-09 for the assign chain), and requiring a
 * second copy in the method docs would just create two texts that drift.
 */
function designDocs(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    let entries: ReturnType<typeof readdirSync>;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, String(entry.name));
      if (entry.isDirectory()) walk(full);
      else if (String(entry.name).endsWith('.md')) out.push(full);
    }
  };
  walk(join(root, '../design'));
  return out;
}

const docs = [
  join(root, 'docs/legacy-ui-migration-guide.md'),
  join(root, 'docs/plans/page-migration-template.md'),
  join(root, 'docs/plans/continue-migration-prompt.md'),
  join(root, 'docs/plans/single-page-migration-prompt.md'),
  ...designDocs(),
];

/**
 * Legacy action keys whose page has been migrated.
 *
 * Add the key when migrating the page, and make sure the action chain is written down
 * (template §2's 动作链 column or a DEC). The value names where it is recorded, so a
 * reader does not have to search.
 */
const MIGRATED: Record<string, string> = {
  'project.assignworkspace': 'DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09',
};

/** Actions whose "second write" is a rollback/restore rather than a second object write. */
const NOT_A_SECOND_WRITE = new Set<string>([
  // `resource.yaml.edit` re-reads and re-applies the same object; the two awaits are
  // read-then-write, not two writes.
  'resource.yaml.edit',
]);

interface ActionChain {
  file: string;
  key: string;
  writes: string[];
}

/** Every legacy action that performs two or more writes in one handler. */
function multiWriteActions(): ActionChain[] {
  const out: ActionChain[] = [];
  for (const file of readdirSync(legacyActions).filter((name) => name.endsWith('.js'))) {
    const text = readFileSync(join(legacyActions, file), 'utf8');
    for (const match of text.matchAll(/'([\w.-]+)':\s*\{/g)) {
      const key = match[1] ?? '';
      const start = match.index === undefined ? 0 : match.index + match[0].length;
      // Brace-match the action body. Crude but sufficient: these files are plain objects
      // with no template literals containing braces at the top level.
      let depth = 1;
      let index = start;
      while (index < text.length && depth > 0) {
        if (text[index] === '{') depth += 1;
        else if (text[index] === '}') depth -= 1;
        index += 1;
      }
      const body = text.slice(start, index);
      const writes = [...body.matchAll(/await\s+[\w.]+\.(create|patch|update|delete|remove|put)\s*\(/g)]
        .map((entry) => entry[1] ?? '');
      if (writes.length >= 2) out.push({ file, key, writes });
    }
  }
  return out;
}

const actions = multiWriteActions();
const docText = docs.map((path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}).join('\n');

describe('migration evidence', () => {
  it('finds the multi-write actions in the legacy console', () => {
    /*
     * A guard on the guard: if the parser silently stops matching (the old files moved, the
     * action shape changed), the per-action assertions below would pass vacuously. Eleven is
     * the count measured on 2026-11-22; it may grow, and that is fine — what must not happen
     * is zero.
     */
    expect(actions.length).toBeGreaterThanOrEqual(11);
    expect(actions.some((action) => action.key === 'project.assignworkspace')).toBe(true);
  });

  it('records every migrated multi-write action', () => {
    const offenders: string[] = [];
    for (const action of actions) {
      if (NOT_A_SECOND_WRITE.has(action.key)) continue;
      if (!(action.key in MIGRATED)) {
        // Not migrated yet: allowed, but the page cannot be called done without this.
        continue;
      }
      if (!docText.includes(action.key)) {
        offenders.push(
          `${action.file}: ${action.key} performs ${action.writes.length} writes but is not named in the migration docs`,
        );
      }
    }
    expect(offenders).toEqual([]);
  });

  it('says where each migrated action chain is written down', () => {
    // A key with no destination is a note to self, not evidence. The destination has to
    // appear in the docs too, or the reader cannot follow it.
    const missing = Object.entries(MIGRATED)
      .filter(([, where]) => !docText.includes(where))
      .map(([key, where]) => `${key} → ${where} (not found in docs)`);
    expect(missing).toEqual([]);
  });

  it('does not list an action that is not actually multi-write', () => {
    /*
     * The ratchet has to mean something: an entry for a single-write action would let a real
     * multi-write action hide behind a stale name. If a listed key stops being multi-write,
     * the legacy code changed and the record needs revisiting.
     */
    const keys = new Set(actions.map((action) => action.key));
    const stale = Object.keys(MIGRATED).filter((key) => !keys.has(key));
    expect(stale).toEqual([]);
  });

  it('counts writes rather than "has an onOk"', () => {
    // The specific shape of the bug: a handler with one obvious write and a second one a
    // few lines later. `project.assignworkspace` must be reported with both verbs.
    const assign = actions.find((action) => action.key === 'project.assignworkspace');
    expect(assign).toBeTruthy();
    expect(assign?.writes).toContain('patch');
    expect(assign?.writes).toContain('create');
  });
});
