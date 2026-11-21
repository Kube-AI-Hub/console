/**
 * Timestamps the way the old console prints them.
 *
 * `YYYY-MM-DD HH:mm:ss` in the reader's own time zone, matching
 * `getLocalTime(...).format('YYYY-MM-DD HH:mm:ss')` in the old console. Not
 * `Intl.DateTimeFormat` with `dateStyle`/`timeStyle`: that renders `2026/11/10
 * 04:16` under `zh-CN` and `11/10/26, 4:16 AM` under `en-US`, so the same cell
 * read differently depending on the reader's browser — and neither matched the
 * console this page replaces.
 *
 * One implementation for every resource: the ConfigMap module learned this the
 * hard way when list and detail each had their own formatting.
 */
export function formatTimestamp(value: string | undefined | null): string {
  if (!value) return '-';
  const date = new Date(value);
  // An unparseable timestamp from upstream should not render `NaN-NaN-NaN`.
  if (Number.isNaN(date.getTime())) return '-';
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * How long ago a timestamp was, in the reader's language.
 *
 * The old console's 事件 column prints an age ("5 分钟前") rather than an absolute
 * time, and that is the useful shape for an event: what a reader wants to know is
 * "is this happening now", not "what clock time was it". The absolute value stays
 * in the cell's `title` so nothing is lost.
 *
 * `now` is a parameter rather than `Date.now()` so a test can pin it; a component
 * that calls this on every render would otherwise produce a value that changes
 * between two assertions.
 */
export function formatAge(
  value: string | undefined | null,
  t: (key: never, params?: Record<string, string | number>) => string,
  now: number = Date.now(),
): string {
  if (!value) return '-';
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '-';
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return t('time.age.seconds' as never, { count: seconds });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t('time.age.minutes' as never, { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('time.age.hours' as never, { count: hours });
  const days = Math.round(hours / 24);
  if (days < 30) return t('time.age.days' as never, { count: days });
  // Past a month an absolute date is more useful than "93 天前".
  return formatTimestamp(value);
}

/**
 * A span, the way the old console's `moment(a).to(b, true)` prints it.
 *
 * `true` there means "no suffix" — `5 小时` rather than `5 小时前` — which is what the
 * event age template needs: it already says 近 … 发生 N 次, so a second "前" would
 * read as two different times.
 *
 * Only the largest unit is kept, matching moment's `to(…, true)` for a single unit.
 */
export function formatDuration(
  from: string | undefined | null,
  t: (key: never, params?: Record<string, string | number>) => string,
  now: number = Date.now(),
): string {
  if (!from) return '-';
  const start = new Date(from).getTime();
  if (Number.isNaN(start)) return '-';
  const seconds = Math.max(0, Math.round((now - start) / 1000));
  if (seconds < 60) return t('time.span.seconds' as never, { count: seconds });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t('time.span.minutes' as never, { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('time.span.hours' as never, { count: hours });
  return t('time.span.days' as never, { count: Math.round(hours / 24) });
}
