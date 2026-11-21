import * as React from 'react';
import { Badge, Popover } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { classificationLabels, formatValue, friendlyName, isFlagValue } from './nodeLabels';

/**
 * A node's classification labels, folded into a few chips.
 *
 * A GPU node carries 44–47 labels and only a handful are the operator's own; the
 * column shows those and hides the rest behind `+N`. Three is the most that fits
 * beside a name at 220px without wrapping, and wrapping is what makes a table row
 * taller than its neighbours.
 *
 * The overflow is a *popover*, not a tooltip: a tooltip is hover-only, cannot be
 * scrolled, and on a cell with a dozen labels the reader needs to read at their own
 * pace and copy the raw key. The content repeats the metadata panel's shape — friendly
 * name, raw key, value — so the same label reads the same way in both places.
 */
export function NodeLabelChips({ labels, name }: {
  labels: Record<string, string>;
  /** Node name, for the automation handle. */
  name: string;
}): React.ReactElement {
  const t = useT();
  const entries = React.useMemo(() => classificationLabels(labels), [labels]);
  const [open, setOpen] = React.useState(false);

  if (entries.length === 0) {
    return <span className="text-ai-fg-faint" data-ai-id={`nodes:labels:${name}`}
      title={t('node.labels.empty')}>-</span>;
  }

  const shown = entries.slice(0, 3);
  const hidden = entries.length - shown.length;

  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1" data-ai-id={`nodes:labels:${name}`}>
      {shown.map(([key, value]) => (
        <Badge key={key} tone="neutral" title={`${key}=${value}`}>{chipText(key, value, t)}</Badge>
      ))}
      {hidden > 0 ? (
        <Popover
          open={open}
          onOpenChange={setOpen}
          align="start"
          className="w-80 p-0"
          trigger={
            <button
              type="button"
              aria-label={t('node.labels.more', { count: hidden })}
              aria-expanded={open}
              data-ai-id={`nodes:labels-more:${name}`}
              className="rounded-ai-sm px-1 text-[11px] text-ai-fg-muted hover:text-ai-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-ring"
            >
              +{hidden}
            </button>
          }
        >
          <div className="flex max-h-72 flex-col overflow-y-auto p-2" data-ai-id={`nodes:labels-panel:${name}`}>
            {/*
              * Every entry, including the three already on the row: the panel is the
              * full list, and a reader who opened it is comparing labels rather than
              * picking up where the chips left off.
              */}
            {entries.map(([key, value]) => {
              const friendly = friendlyName(key);
              return (
                <div key={key} className="flex min-w-0 flex-col gap-0.5 border-b border-ai-line py-1.5 last:border-b-0">
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    {friendly ? <span className="text-xs font-medium text-ai-fg">{friendly}</span> : null}
                    {/* The raw key is what goes into `kubectl`, so it is never hidden. */}
                    <span className="break-all font-ai-mono text-[11px] text-ai-fg-muted">{key}</span>
                  </span>
                  <span className="break-all text-xs text-ai-fg-secondary">{formatValue(value, t)}</span>
                </div>
              );
            })}
          </div>
        </Popover>
      ) : null}
    </span>
  );
}

/**
 * The chip's text: the readable name when there is one, plus the value unless it is a
 * bare flag.
 *
 * A flag value adds nothing — `node-role.kubernetes.io/storage=true` says only that the
 * label is there, and the role column already says it. `vgpu=off` is not a flag, so it
 * keeps its value, which is the whole point of the label.
 */
function chipText(key: string, value: string, t: ReturnType<typeof useT>): string {
  const label = friendlyName(key) ?? key;
  return isFlagValue(value) ? label : `${label}=${formatValue(value, t)}`;
}
