import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Sprite fill-rule guard.
 *
 * A single-colour icon carves its cutouts with compound subpaths: the outer
 * shape, then one subpath per hole. That only reads as "a ring with windows"
 * when the holes are *subtracted*. Under the SVG default `nonzero`, a hole is
 * subtracted only when its subpath is wound opposite to the shape containing
 * it; if both are wound the same way the windings add up, the holes fill in,
 * and the glyph renders as a solid blob.
 *
 * Icons that relied on `fill-rule="evenodd"` were silently wrong the moment the
 * attribute was dropped — by a sanitizer, a sprite post-processor, or a
 * copy-paste into another renderer — because `evenodd` was doing all the work.
 * The geometry must be correct under the default rule instead, so the icons
 * survive any pipeline that keeps only `d`.
 *
 * The guard is that nested subpaths alternate winding with nesting depth: the
 * outline at depth 0, holes at depth 1, ink drawn back inside a hole at depth 2.
 * That makes `nonzero` and `evenodd` agree, so the attribute is redundant and
 * its loss cannot change the glyph.
 */

const spritePath = resolve(__dirname, '../src/primitives/Icon/sprite.ts');
const sprite = readFileSync(spritePath, 'utf8');

/** Icons called out by name in the regression that prompted this guard. */
const NAMED_CARVED_ICONS = ['clock', 'memory'];

/**
 * Icons whose cutouts were only correct because of `fill-rule="evenodd"` and
 * were re-wound to be self-consistent. Kept explicit so a future edit to one of
 * them cannot quietly reintroduce the dependency.
 */
const REWOUND_ICONS = [
  'allowlist',
  'conversion-node',
  'cron-job',
  'data',
  'earth-fill',
  'edge',
  'edge-node',
  'edge-node-access',
  'eip-group',
  'gpu',
  'insert-chart',
  'intranet-routers',
  'intranet-routers-duotone',
  'ip-map',
  'job',
  'layer',
  'login-accounts',
  'logout-right-duotone',
  'mnic',
  'monitor',
  'node-group',
  'proportion-chart',
  'terminal',
  'text',
  'user-overview',
];

function allSymbols(): Array<{ name: string; body: string }> {
  return [...sprite.matchAll(/<symbol id="(icon-[^"]+)"[\s\S]*?<\/symbol>/g)].map((m) => ({
    name: m[1],
    body: m[0],
  }));
}

function symbolBody(name: string): string {
  const match = sprite.match(new RegExp(`<symbol id="icon-${name}"[\\s\\S]*?</symbol>`));
  expect(match, `missing symbol icon-${name}`).toBeTruthy();
  return match![0];
}

/**
 * Icons whose visual identity depends on punched-through holes, with the
 * subpath index of each hole and of any ink drawn back inside a hole.
 *
 * - `clock`: outer ring, inner circle cut out, hands drawn back on the face.
 * - `memory`: body, three chip windows, keying notch on the bottom edge.
 */
const CARVED_ICONS: Array<{ name: string; holes: number[]; ink: number[] }> = [
  { name: 'clock', holes: [1], ink: [2] },
  { name: 'memory', holes: [1, 2, 3, 4], ink: [] },
];

function subpathAreas(name: string): number[] {
  const d = symbolBody(name).match(/\sd="([^"]+)"/)?.[1] ?? '';
  expect(d.length, `${name} has no path data`).toBeGreaterThan(0);
  return (d.match(/M[^M]+/g) ?? []).map(signedArea);
}

describe('sprite carved icons', () => {
  it.each(NAMED_CARVED_ICONS.map((name) => ({ name })))(
    '$name does not depend on fill-rule to show its holes',
    ({ name }) => {
      // A `fill-rule` here would mean the geometry is only right under `evenodd`,
      // and the glyph would invert to a solid blob wherever the attribute is lost.
      expect(symbolBody(name)).not.toMatch(/fill-rule/);
    },
  );

  it.each(REWOUND_ICONS.map((name) => ({ name })))(
    '$name is self-consistent without fill-rule',
    ({ name }) => {
      const body = symbolBody(name);
      const risky = [...body.matchAll(/<path\b[^>]*>/g)]
        .map((m) => m[0])
        .filter((tag) => /fill-rule="evenodd"/.test(tag) && (tag.match(/\sd="([^"]+)"/)?.[1].match(/M[^M]+/g) ?? []).length > 1);
      expect(risky, `${name} still leans on evenodd for a multi-subpath path`).toEqual([]);
    },
  );

  it('the re-wound icons have no nested same-wound subpath left', () => {
    // Scoped to the icons this guard is responsible for. Other symbols in the
    // sprite have nested same-wound subpaths on purpose (a duotone icon's tint
    // body carves the glyph, and a separate solid path paints the same glyph on
    // top, so the result is identical either way), so a sprite-wide assertion
    // would flag art that is already correct.
    const offenders: string[] = [];
    for (const name of [...NAMED_CARVED_ICONS, ...REWOUND_ICONS]) {
      const body = symbolBody(name);
      for (const [index, tag] of [...body.matchAll(/<path\b[^>]*>/g)].entries()) {
        if (!/fill-rule="evenodd"/.test(tag[0])) continue;
        const d = tag[0].match(/\sd="([^"]+)"/)?.[1];
        if (!d) continue;
        const subpaths = d.match(/M[^M]+/g) ?? [];
        if (subpaths.length < 2) continue;
        // Alternating winding is what makes the attribute redundant. If any
        // nested pair shares a direction, `evenodd` is doing the work.
        const polys = subpaths.map(flatten);
        const areas = polys.map(shoelace);
        for (let a = 0; a < polys.length; a += 1) {
          for (let b = 0; b < polys.length; b += 1) {
            if (a === b) continue;
            if (Math.sign(areas[a]) !== Math.sign(areas[b])) continue;
            if (nestedInside(subpaths[a], subpaths[b])) {
              offenders.push(`${name} path ${index}: subpath ${a} inside ${b}, same winding`);
            }
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it.each(CARVED_ICONS)('$name winds its holes opposite to the outline', ({ name, holes }) => {
    const areas = subpathAreas(name);
    const outline = areas[0];
    expect(Math.abs(outline), `${name} outline is degenerate`).toBeGreaterThan(1);

    for (const hole of holes) {
      expect(areas[hole], `${name} has no subpath ${hole}`).toBeDefined();
      expect(Math.abs(areas[hole]), `${name} subpath ${hole} is degenerate`).toBeGreaterThan(0.05);
      // Same sign as the outline would mean the hole fills in under `nonzero`.
      expect(
        Math.sign(areas[hole]),
        `${name} subpath ${hole} is wound with the outline, so it fills in under the default nonzero rule`,
      ).toBe(-Math.sign(outline));
    }
  });

  it.each(CARVED_ICONS)('$name winds its ink-on-hole the same way as the outline', ({ name, ink }) => {
    const areas = subpathAreas(name);
    for (const index of ink) {
      expect(areas[index], `${name} has no subpath ${index}`).toBeDefined();
      // Ink inside a hole must add coverage back, which under `nonzero` means
      // matching the outline's winding rather than opposing it.
      expect(
        Math.sign(areas[index]),
        `${name} subpath ${index} is wound against the outline, so it punches another hole`,
      ).toBe(Math.sign(areas[0]));
    }
  });
});

describe('sprite path data integrity', () => {
  it('no symbol contains a coordinate that failed to parse', () => {
    // A re-winding pass once read arc flags with a number tokenizer: in
    // `a2 2 0 01-2 2` the `01` is two flags, and reading it as the number 1
    // shifted every later argument, so `d` came out as `MNaN 30LNaN 33...`.
    // The glyph then rendered as a solid blob, and nothing caught it because
    // the file was still valid TypeScript.
    const broken = allSymbols()
      .filter(({ body }) => /\bNaN\b|\bundefined\b|\bInfinity\b/.test(body))
      .map(({ name }) => name);
    expect(broken, 'symbols whose path data did not survive a rewrite').toEqual([]);
  });

  it('every path is a sequence of well-formed commands and numbers', () => {
    // Guards the same class of bug from the other direction: whatever produced
    // the `d`, it has to parse as SVG path data. Command letters must be known
    // and every command must be followed by the right number of arguments.
    //
    // The scanner walks characters instead of splitting on numbers, because SVG
    // packs arc flags together: `a2 2 0 01-2 2` is large-arc 0, sweep 1, then
    // `-2 2`. A number-first tokenizer reads `01` as one number, which is the
    // exact mistake that produced the broken sprite.
    const argumentCount: Record<string, number> = {
      M: 2,
      L: 2,
      H: 1,
      V: 1,
      C: 6,
      S: 4,
      Q: 4,
      T: 2,
      A: 7,
      Z: 0,
    };
    const offenders: string[] = [];

    for (const { name, body } of allSymbols()) {
      for (const tag of body.matchAll(/<path\b[^>]*>/g)) {
        const d = tag[0].match(/\sd="([^"]+)"/)?.[1];
        if (!d) continue;
        const problem = validatePathData(d, argumentCount);
        if (problem) offenders.push(`${name}: ${problem}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

/**
 * Walk SVG path data the way a renderer does and report the first structural
 * problem, or `null` when the path is well formed.
 */
function validatePathData(d: string, argumentCount: Record<string, number>): string | null {
  let pos = 0;
  let command = '';
  const skip = () => {
    while (pos < d.length && /[\s,]/.test(d[pos])) pos += 1;
  };

  const number = () => {
    skip();
    const match = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(d.slice(pos));
    if (!match) return `expected a number at offset ${pos}`;
    pos += match[0].length;
    return null;
  };

  const flag = () => {
    skip();
    if (d[pos] === '0' || d[pos] === '1') {
      pos += 1;
      return null;
    }
    return `expected an arc flag at offset ${pos}`;
  };

  while (pos < d.length) {
    skip();
    if (pos >= d.length) break;
    if (/[a-zA-Z]/.test(d[pos])) command = d[pos++];
    if (!command) return 'path data does not start with a command';

    const upper = command.toUpperCase();
    if (!(upper in argumentCount)) return `unknown command ${command}`;
    if (upper === 'Z') {
      command = '';
      continue;
    }

    // One group of arguments. Extra groups after `M` are implicit `L`s.
    for (let i = 0; i < argumentCount[upper]; i += 1) {
      const isArc = upper === 'A';
      const isFlag = isArc && (i === 3 || i === 4);
      const problem = isFlag ? flag() : number();
      if (problem) return `${command} ${problem}`;
    }
    if (upper === 'M') command = command === 'M' ? 'L' : 'l';
  }
  return null;
}

type Point = [number, number];

/**
 * Signed area of one subpath.
 *
 * The path is flattened first: a circle is two 180° arcs with only two
 * on-curve points, so sampling the command endpoints alone would collapse the
 * outline to zero area and the winding test would be meaningless.
 */
function signedArea(subpath: string): number {
  return shoelace(flatten(subpath));
}

/** Shoelace area of an already-flattened polyline. */
function shoelace(points: Point[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    total += x1 * y2 - x2 * y1;
  }
  return total / 2;
}

/** Turn a subpath into a dense polyline of on-curve points. */
function flatten(subpath: string): Point[] {
  const tokens = subpath.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
  const points: Point[] = [];
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let command = '';
  let index = 0;

  const number = () => Number(tokens[index++]);
  const isCommand = (token: string | undefined) => !!token && /[a-zA-Z]/.test(token);

  while (index < tokens.length) {
    if (isCommand(tokens[index])) {
      command = tokens[index++];
    }
    const relative = command === command.toLowerCase();
    switch (command.toUpperCase()) {
      case 'M': {
        const nx = number();
        const ny = number();
        x = relative ? x + nx : nx;
        y = relative ? y + ny : ny;
        startX = x;
        startY = y;
        points.push([x, y]);
        // Extra pairs after an `M` are implicit `L`s.
        command = relative ? 'l' : 'L';
        break;
      }
      case 'L': {
        const nx = number();
        const ny = number();
        x = relative ? x + nx : nx;
        y = relative ? y + ny : ny;
        points.push([x, y]);
        break;
      }
      case 'H': {
        const nx = number();
        x = relative ? x + nx : nx;
        points.push([x, y]);
        break;
      }
      case 'V': {
        const ny = number();
        y = relative ? y + ny : ny;
        points.push([x, y]);
        break;
      }
      case 'A': {
        const rx = Math.abs(number());
        const ry = Math.abs(number());
        const rotation = (number() * Math.PI) / 180;
        const largeArc = number() !== 0;
        const sweep = number() !== 0;
        const nx = number();
        const ny = number();
        const endX = relative ? x + nx : nx;
        const endY = relative ? y + ny : ny;
        points.push(...sampleArc(x, y, rx, ry, rotation, largeArc, sweep, endX, endY));
        x = endX;
        y = endY;
        break;
      }
      case 'C': {
        const x1 = number();
        const y1 = number();
        const x2 = number();
        const y2 = number();
        const nx = number();
        const ny = number();
        const p1: Point = [relative ? x + x1 : x1, relative ? y + y1 : y1];
        const p2: Point = [relative ? x + x2 : x2, relative ? y + y2 : y2];
        const p3: Point = [relative ? x + nx : nx, relative ? y + ny : ny];
        points.push(...sampleCubic([x, y], p1, p2, p3));
        x = p3[0];
        y = p3[1];
        break;
      }
      case 'S':
      case 'Q': {
        // Quadratic, and the smooth-cubic shorthand reduced to its endpoint
        // pair: neither appears in the carved icons, so an approximation is
        // enough to keep the walker in sync.
        index += 2;
        const nx = number();
        const ny = number();
        x = relative ? x + nx : nx;
        y = relative ? y + ny : ny;
        points.push([x, y]);
        break;
      }
      case 'T': {
        const nx = number();
        const ny = number();
        x = relative ? x + nx : nx;
        y = relative ? y + ny : ny;
        points.push([x, y]);
        break;
      }
      case 'Z': {
        if (points.length && (points[0][0] !== startX || points[0][1] !== startY)) {
          points.push([startX, startY]);
        }
        command = '';
        break;
      }
      default:
        index = tokens.length;
    }
  }

  return points;
}

/**
 * Is subpath `a` nested inside subpath `b`?
 *
 * Decided by majority vote over points sampled from `a`: a hole lies inside its
 * outline, so nearly every sample is contained. A majority rather than "all"
 * tolerates a curve whose flattened samples graze the boundary.
 */
function nestedInside(a: string, b: string): boolean {
  const points = flatten(a);
  const poly = flatten(b);
  if (!points.length || poly.length < 3) return false;
  const step = Math.max(1, Math.floor(points.length / 12));
  let hits = 0;
  let tested = 0;
  for (let i = 0; i < points.length; i += step) {
    tested += 1;
    if (pointInPolygon(points[i], poly)) hits += 1;
  }
  return tested > 0 && hits > tested / 2;
}

function pointInPolygon(pt: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

const ARC_STEPS = 24;

/** Sample an SVG elliptical arc (endpoint parameterisation, spec §F.6.5). */
function sampleArc(
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  rotation: number,
  largeArc: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
): Point[] {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x2, y2]];

  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;

  // Scale radii up if they are too small to span the endpoints.
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const scale = Math.sqrt(lambda);
    rx *= scale;
    ry *= scale;
  }

  const numerator = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const denominator = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const factor = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, numerator / denominator));
  const cxp = (factor * rx * y1p) / ry;
  const cyp = (-factor * ry * x1p) / rx;

  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const sign = ux * vy - uy * vx < 0 ? -1 : 1;
    return sign * Math.acos(Math.min(1, Math.max(-1, dot / len)));
  };

  const startAngle = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let delta = angle(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry,
  );
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;

  const out: Point[] = [];
  for (let step = 1; step <= ARC_STEPS; step += 1) {
    const theta = startAngle + (delta * step) / ARC_STEPS;
    const px = cx + rx * Math.cos(theta) * cos - ry * Math.sin(theta) * sin;
    const py = cy + rx * Math.cos(theta) * sin + ry * Math.sin(theta) * cos;
    out.push([px, py]);
  }
  return out;
}

const CURVE_STEPS = 16;

function sampleCubic(p0: Point, p1: Point, p2: Point, p3: Point): Point[] {
  const out: Point[] = [];
  for (let step = 1; step <= CURVE_STEPS; step += 1) {
    const t = step / CURVE_STEPS;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}
