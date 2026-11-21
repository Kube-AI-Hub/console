import { describe, expect, it } from 'vitest';
import { linkKind } from '../src/pages/cluster/NodeTopology';

/**
 * Link classification.
 *
 * The matrix carries NVIDIA's own tokens (`NV12`, `PXB`, `NODE`, …). They are the
 * accurate spelling and the tooltip keeps them, but a reader cannot tell a 600 GB/s
 * NVLink from a PCIe hop by looking at four characters — the colour comes from this
 * mapping, so a token landing in the wrong class silently misleads.
 *
 * The classes are the *speed* tiers, not the token families: `PIX` and `PHB` are both
 * PCIe yet one crosses the CPU, which is why the raw token stays in the tooltip.
 */
describe('linkKind', () => {
  it('maps NVLink tokens to the fast class', () => {
    expect(linkKind('NV1')).toBe('nvlink');
    expect(linkKind('NV12')).toBe('nvlink');
    expect(linkKind('NV18')).toBe('nvlink');
  });

  it('maps every PCIe token to one class', () => {
    // `PHB` crosses the CPU and is slower than `PIX`, but both are PCIe; the tooltip
    // keeps the distinction so the colour does not have to.
    for (const token of ['PIX', 'PXB', 'PHB']) expect(linkKind(token)).toBe('pcie');
    // Cambricon and MetaX spell their in-host links differently.
    for (const token of ['H_B', 'SGL', 'MUL', 'MLK1']) expect(linkKind(token)).toBe('pcie');
  });

  it('maps cross-NUMA and cross-socket tokens to the slow class', () => {
    for (const token of ['NODE', 'SYS']) expect(linkKind(token)).toBe('bridge');
  });

  it('separates the diagonal from a real link', () => {
    expect(linkKind('X')).toBe('self');
    expect(linkKind('x')).toBe('self');
  });

  it('treats empty and placeholder cells as no link', () => {
    expect(linkKind('')).toBe('none');
    expect(linkKind('-')).toBe('none');
    expect(linkKind('   ')).toBe('none');
    expect(linkKind('???')).toBe('none');
  });

  it('is case-insensitive', () => {
    // The API has shipped both cases across driver versions.
    expect(linkKind('nv12')).toBe('nvlink');
    expect(linkKind('pxb')).toBe('pcie');
    expect(linkKind('node')).toBe('bridge');
  });
});
