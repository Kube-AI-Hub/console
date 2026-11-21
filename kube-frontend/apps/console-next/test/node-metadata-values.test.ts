import { describe, expect, it } from 'vitest';
import { prettyJson, summarize, valueShape, LONG_VALUE } from '../src/pages/cluster/nodeLabels';

/**
 * Value shapes.
 *
 * A node's annotations are machine records: `hami.io/node-gpu-info` is 2877 characters
 * of single-line JSON and `hami.io/node-mlu-register` is a 1359-character array. Drawn
 * as one line they push the key off-screen; drawn as raw text they are unreadable even
 * when they fit. The classification decides which of those two failures is avoided, so
 * the cases below are the shapes that actually occur on a node.
 */
const translate = (key: string, params?: Record<string, unknown>) =>
  params ? `${key}:${JSON.stringify(params)}` : key;

describe('valueShape', () => {
  it('recognises an object', () => {
    expect(valueShape('{"csi.juicefs.com":"njc-0f06-ai02-ds4"}')).toBe('json');
  });

  it('recognises an array', () => {
    expect(valueShape('[{"id":"12013010","index":0}]')).toBe('json');
  });

  it('recognises a machine-written comma list', () => {
    // No spaces: prose with commas has them, a device-plugin list does not.
    expect(valueShape('nvidia.com/gpu,nvidia.com/vgpu,nvidia.com/gpumem')).toBe('list');
  });

  it('keeps prose with commas as text', () => {
    expect(valueShape('gpu, memory, and storage')).toBe('text');
  });

  it('does not treat a bare scalar or a broken object as JSON', () => {
    expect(valueShape('vxlan')).toBe('text');
    expect(valueShape('0')).toBe('text');
    expect(valueShape('{not json')).toBe('text');
    expect(valueShape('[1,2')).toBe('text');
  });

  it('treats a quoted string as text, not JSON', () => {
    // `JSON.parse('"x"')` succeeds, but a scalar in quotes is not a structure worth
    // pretty-printing.
    expect(valueShape('"plain"')).toBe('text');
  });
});

describe('prettyJson', () => {
  it('indents a compact object', () => {
    expect(prettyJson('{"a":1}')).toBe('{\n  "a": 1\n}');
  });

  it('returns the input when it does not parse', () => {
    expect(prettyJson('{not json')).toBe('{not json');
  });
});

describe('summarize', () => {
  it('counts array items', () => {
    expect(summarize('[1,2,3]', translate as never)).toContain('3');
  });

  it('counts object fields', () => {
    expect(summarize('{"a":1,"b":2}', translate as never)).toContain('2');
  });

  it('counts list entries', () => {
    expect(summarize('a.b,c.d,e.f', translate as never)).toContain('3');
  });
});

describe('LONG_VALUE', () => {
  it('is short enough to fit one row and long enough to be worth collapsing', () => {
    // The threshold is a judgement, not a measurement: below ~80 a two-line value is
    // not worth a control, above ~200 the collapsed line is itself a wall of text.
    expect(LONG_VALUE).toBeGreaterThanOrEqual(80);
    expect(LONG_VALUE).toBeLessThanOrEqual(200);
  });
});
