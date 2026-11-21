import { describe, expect, it } from 'vitest';
import {
  classificationFacets, classificationLabels, isClassificationLabel,
} from '@/pages/cluster/nodeLabels';

/**
 * Which labels count as "how the operator classified this machine".
 *
 * A GPU node carries 44–47 labels; all but a handful come from Kubernetes, the node
 * feature discovery agent or a device plugin. Those are hardware facts, and most of
 * them already have a column. What the label column and its filter are for is the
 * operator's own keys — the pool, the purpose, whether vGPU is on.
 *
 * The classifier is a deny-list on purpose: an unknown key is *kept*, because a label
 * nobody anticipated is far more likely to be an operator's than a new system prefix.
 * The failure mode is one extra chip, not an invisible label.
 */
describe('isClassificationLabel', () => {
  it.each([
    'kubernetes.io/hostname',
    'beta.kubernetes.io/os',
    'feature.node.kubernetes.io/pci-10de.present',
    'node.kubernetes.io/instance-type',
    'node-role.kubernetes.io/control-plane',
    'topology.kubernetes.io/zone',
    'volume.kubernetes.io/selected-node',
    'nvidia.com/gpu.product',
    'amd.com/gpu',
    'huawei.com/Ascend910',
    'cambricon.com/mlu',
    'mthreads.com/gpu',
    'metax-tech.com/gpu',
  ])('excludes the platform label %s', (key) => {
    expect(isClassificationLabel(key)).toBe(false);
  });

  it.each([
    ['vgpu', 'off'],
    ['vxpu', 'off'],
    ['lubricant-demo/node-purpose', 'flash-next-training'],
    ['pool', 'gpu-a'],
    ['team', 'training'],
    ['my-own-key', 'x'],
  ])('keeps the operator label %s=%s', (key) => {
    expect(isClassificationLabel(key)).toBe(true);
  });

  it('drops the keys a dedicated column already shows', () => {
    // The compute-card column reads these; repeating them in the label column would
    // print the same fact twice in one row.
    expect(isClassificationLabel('xpu')).toBe(false);
    expect(isClassificationLabel('xpu-vendor')).toBe(false);
    expect(isClassificationLabel('xpu-model')).toBe(false);
  });

  it('keeps an unknown vendor prefix rather than guessing it is a system label', () => {
    // Deny-list behaviour: a future accelerator's prefix is not in the table yet, and
    // hiding the operator's label would be the worse failure.
    expect(isClassificationLabel('some-new-vendor.com/gpu')).toBe(true);
  });
});

describe('classificationLabels', () => {
  it('returns only the operator labels, sorted by key', () => {
    const labels = {
      'kubernetes.io/hostname': 'a100-04',
      'nvidia.com/gpu.product': 'A100',
      vgpu: 'off',
      'lubricant-demo/node-purpose': 'flash-next-training',
      'xpu-vendor': 'nvidia',
    };
    expect(classificationLabels(labels)).toEqual([
      ['lubricant-demo/node-purpose', 'flash-next-training'],
      ['vgpu', 'off'],
    ]);
  });

  it('returns nothing for a node with only platform labels', () => {
    expect(classificationLabels({ 'kubernetes.io/os': 'linux' })).toEqual([]);
  });
});

describe('classificationFacets', () => {
  it('drops platform pairs and orders by how many nodes share them', () => {
    const pairs = [
      { key: 'nvidia.com/gpu.product', value: 'A100', count: 3 },
      { key: 'vgpu', value: 'off', count: 3 },
      { key: 'lubricant-demo/node-purpose', value: 'training', count: 1 },
      { key: 'pool', value: 'gpu-a', count: 2 },
    ];
    // Count first: the label 200 machines share is more useful at the top of the
    // dropdown than the one that appears once.
    expect(classificationFacets(pairs).map((entry) => `${entry.key}=${entry.value}`))
      .toEqual(['vgpu=off', 'pool=gpu-a', 'lubricant-demo/node-purpose=training']);
  });

  it('sorts deterministically when counts tie', () => {
    const pairs = [
      { key: 'b', value: '2', count: 1 },
      { key: 'a', value: '1', count: 1 },
    ];
    expect(classificationFacets(pairs).map((entry) => entry.key)).toEqual(['a', 'b']);
  });
});
