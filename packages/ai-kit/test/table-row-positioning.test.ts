import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A `<tr>` must not become a positioned element.
 *
 * `table-layout: auto` aligns the header and body columns by treating every row as a
 * table row. Give a `<tr>` `position: relative` — which `.ai-spotlight` does — and the
 * browser stops doing that: the body cells shift one column right while the header
 * stays put. The visible result is a table whose labels sit over the wrong values.
 *
 * This happened for real: `spotlightRows` added `.ai-spotlight` to the allocation
 * table's rows, and every resource name landed under 总量 instead of 资源. jsdom does
 * not lay out tables, so a rendering test cannot catch it — hence a source check.
 */
const PRIMITIVES = join(__dirname, '..', 'src', 'primitives');

describe('Table row positioning', () => {
  it('does not put a positioning class on the row element', () => {
    const source = readFileSync(join(PRIMITIVES, 'Table.tsx'), 'utf8');
    // The row's className block is the one that also carries `border-b border-ai-line`.
    const start = source.indexOf("'border-b border-ai-line transition-colors duration-ai-fast'");
    // The row block ends where the clickable cue is decided. That cue covers both a
    // host-supplied `onRowClick` and a row that expands on click, so the marker names
    // the expression rather than one of its two terms.
    const end = source.indexOf("&& 'cursor-pointer',");
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const rowBlock = source.slice(start, end);
    /*
     * Only the string literals matter: the block's comment explains *why*
     * `.ai-spotlight` is not used, and matching prose would flag the explanation.
     */
    const classLiterals = [...rowBlock.matchAll(/'([^']*)'/g)].map((match) => match[1]).join(' ');
    expect(classLiterals).not.toMatch(/ai-spotlight/);
    expect(classLiterals).not.toMatch(/(?:^|\s)(?:relative|absolute|fixed)(?:\s|$)/);
  });

  it('keeps the row hover cue on the first cell instead', () => {
    // The accent bar is an inset shadow on `td:first-child`, which needs no
    // positioning context and cannot affect column widths.
    const source = readFileSync(join(PRIMITIVES, 'Table.tsx'), 'utf8');
    expect(source).toContain('[&>td:first-child]:shadow-');
  });
});
