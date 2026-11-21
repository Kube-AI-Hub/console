import { describe, expect, it } from 'vitest';
import { formatAge, formatDuration } from '../src/lib/time';

/**
 * Relative ages for the event column.
 *
 * The old console's 事件 card prints "5 分钟前" rather than a clock time, and that is
 * the useful shape for an event: the reader wants "is this happening now". The
 * absolute value stays in the cell's tooltip, so this function only has to be right
 * about the bucket, not about precision.
 *
 * `now` is injected on purpose — the component calls this on every render, and a
 * function that read `Date.now()` itself would produce a different string between
 * two assertions in the same test.
 */
const NOW = Date.parse('2026-11-21T12:00:00Z');
const translate = (key: string, params?: Record<string, string | number>) => `${key}:${params?.['count'] ?? ''}`;

describe('formatAge', () => {
  it('reports seconds under a minute', () => {
    expect(formatAge('2026-11-21T11:59:30Z', translate, NOW)).toBe('time.age.seconds:30');
  });

  it('reports minutes under an hour', () => {
    expect(formatAge('2026-11-21T11:55:00Z', translate, NOW)).toBe('time.age.minutes:5');
  });

  it('reports hours under a day', () => {
    expect(formatAge('2026-11-21T09:00:00Z', translate, NOW)).toBe('time.age.hours:3');
  });

  it('reports days under a month', () => {
    expect(formatAge('2026-11-18T12:00:00Z', translate, NOW)).toBe('time.age.days:3');
  });

  it('falls back to an absolute date past a month', () => {
    // "93 天前" is harder to place than the date itself.
    const old = formatAge('2026-08-01T12:00:00Z', translate, NOW);
    expect(old).toMatch(/^2026-08-01 /);
  });

  it('does not render a negative age for a clock that is ahead', () => {
    // An apiserver a few seconds ahead of the browser would otherwise say "-2 秒前".
    expect(formatAge('2026-11-21T12:00:30Z', translate, NOW)).toBe('time.age.seconds:0');
  });

  it('returns a dash for missing or unparseable values', () => {
    expect(formatAge('', translate, NOW)).toBe('-');
    expect(formatAge(null, translate, NOW)).toBe('-');
    expect(formatAge('not-a-date', translate, NOW)).toBe('-');
  });
});

/**
 * Spans for the event age bracket.
 *
 * `3 分钟前（近 5 小时发生 7 次）` needs both halves: the age of the last occurrence
 * and the span the repeats cover. The span has no suffix — the sentence already says
 * 近 … 发生, and a second "前" would read as two different times.
 */
describe('formatDuration', () => {
  it('reports the largest unit without a suffix', () => {
    expect(formatDuration('2026-11-21T11:59:30Z', translate, NOW)).toBe('time.span.seconds:30');
    expect(formatDuration('2026-11-21T11:55:00Z', translate, NOW)).toBe('time.span.minutes:5');
    expect(formatDuration('2026-11-21T07:00:00Z', translate, NOW)).toBe('time.span.hours:5');
    expect(formatDuration('2026-11-19T12:00:00Z', translate, NOW)).toBe('time.span.days:2');
  });

  it('returns a dash when the start is missing', () => {
    // `deprecatedFirstTimestamp` is absent on some single-occurrence events.
    expect(formatDuration('', translate, NOW)).toBe('-');
    expect(formatDuration(undefined, translate, NOW)).toBe('-');
  });

  it('does not go negative for a start in the future', () => {
    expect(formatDuration('2026-11-21T12:00:30Z', translate, NOW)).toBe('time.span.seconds:0');
  });
});
