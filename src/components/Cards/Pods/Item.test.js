/*
 * This file is part of Kube AI Hub.
 * Copyright (C) 2026 Kube AI Hub.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import React from 'react'

import PodItem from './Item'

/**
 * The node detail's 容器组 card, as the reader sees it.
 *
 * Three defects were found on the deployed page (mlu370, `njc-0f06-ai02-ds4`,
 * 2026-11-22). Each looked like a different feature working rather than a bug:
 *
 * 1. A healthy pod's status printed `Running` while `已完成` came out translated —
 *    the dictionary spells the key `RUNNING`, and the card passed `Running` to `t()`.
 * 2. A pod with a real CPU and memory reading printed 「未发现监控数据」, because the
 *    guard also required a GPU series and this node reports GPU for one pod of 185.
 * 3. The four chart slots were drawn even when a metric had no series, leaving
 *    bordered empty boxes with no title and no line.
 *
 * Asserted on the card's own methods rather than on rendered markup, because neither
 * renderer available here can mount it: enzyme's React 16 adapter cannot drive React
 * 18 (`detectFiberTags` throws), and `react-dom/server` refuses the `Tooltip` portals.
 * Every claim below is about a value the component computes, so the method is the
 * honest subject.
 */

/** The production dictionary, reduced to the keys this card resolves. */
const DICT = {
  RUNNING: '运行中',
  COMPLETED: '已完成',
  WAITING: '等待中',
  TERMINATED: '已终止',
  NO_MONITORING_DATA: '未发现监控数据',
  GPU: 'GPU',
  GPU_MEMORY: 'GPU 显存',
  CPU: 'CPU',
  MEMORY: '内存',
  USED: '已使用',
  LOADING: '加载中',
}

let realT

beforeEach(() => {
  realT = global.t
  /*
   * A literal lookup, like `@pitrix/lego-locale`: an unknown key comes back unchanged.
   * That is the behaviour that let `Running` reach the UI, so the test must reproduce
   * it rather than use an identity stub that hides the bug.
   */
  global.t = key => DICT[key] ?? key
})

afterEach(() => {
  global.t = realT
})

/** One running pod with CPU and memory series and no GPU series. */
function runningPod(overrides = {}) {
  return {
    name: 'ks-console-1',
    namespace: 'kubesphere-system',
    uid: 'uid-1',
    createTime: '2026-11-22T03:44:19Z',
    podIp: '10.233.64.107',
    networksStatus: [],
    podStatus: { status: 'Running', type: 'running' },
    containers: [
      { name: 'ks-console', image: 'registry/ks-console:1', ready: true },
    ],
    initContainers: [],
    status: { containerStatuses: [{ name: 'ks-console', ready: true }] },
    ...overrides,
  }
}

const CPU_SERIES = {
  metric_name: 'pod_cpu_usage',
  values: [
    [1795284000, '0.006'],
    [1795284060, '0.008'],
  ],
}
const MEMORY_SERIES = {
  metric_name: 'pod_memory_usage_wo_cache',
  values: [
    [1795284000, '74300000'],
    [1795284060, '74200000'],
  ],
}

/** The card instance, with props the way `Cards/Pods` passes them. */
function card({ detail = runningPod(), metrics = {} } = {}) {
  return new PodItem({
    detail,
    metrics,
    prefix: '/clusters/host',
    isExpand: false,
    onExpand: () => {},
  })
}

/** The chart titles `renderMonitorings` decided to draw. */
function chartTitles(instance) {
  const tree = instance.renderMonitorings()
  // The "nothing reported" branch returns a plain div with the message.
  if (typeof tree.props.children === 'string') return [tree.props.children]
  const charts = tree.props.children
  return React.Children.toArray(charts.props.children).map(
    child => child.props.children.props.title
  )
}

describe('node pod card', () => {
  it('prints the translated status for a running pod, not the raw enum', () => {
    expect(card().status.label).toBe('运行中')
  })

  it('keeps the raw status where a lookup depends on it', () => {
    // `isCreating` compares against `ContainerCreating`; translating `name` in place
    // would silently stop the "still starting" branch from ever matching.
    const instance = card({
      detail: runningPod({
        podStatus: { status: 'ContainerCreating', type: 'warning' },
      }),
    })
    expect(instance.isCreating).toBe(true)
    expect(instance.status.name).toBe('ContainerCreating')
  })

  it('shows the readings when only CPU and memory were reported', () => {
    // 174 CPU series and 1 GPU series on this node: a GPU-optional guard is what makes
    // the common case (no GPU) still draw the two host metrics.
    const titles = chartTitles(
      card({ metrics: { cpu: CPU_SERIES, memory: MEMORY_SERIES } })
    )
    expect(titles).toEqual(['CPU', 'MEMORY'])
  })

  it('says so when nothing at all was reported', () => {
    const titles = chartTitles(card({ metrics: {} }))
    expect(titles).toEqual(['未发现监控数据'])
  })

  it('does not draw an empty chart for a metric with no series', () => {
    // Two charts for two reported metrics; the GPU pair is absent, not blank.
    const titles = chartTitles(
      card({
        metrics: {
          gpu: { metric_name: 'pod_gpu_usage', values: [[1795284000, '0']] },
          cpu: CPU_SERIES,
          memory: MEMORY_SERIES,
        },
      })
    )
    expect(titles).toEqual(['GPU', 'CPU', 'MEMORY'])
    expect(titles).not.toContain('GPU 显存')
  })
})
