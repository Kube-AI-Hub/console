/**
 * Formatting for **monitoring values** (numbers the API reports), as opposed to
 * Kubernetes quantities (strings an object declares).
 *
 * `lib/quantity.ts` parses `255600m` / `3170330328Ki` out of a manifest; the monitoring
 * API answers plain numbers — cores as a float, memory as bytes. Two pages show those
 * numbers (应用资源监控 and 节点详情的容器组页签), and a second copy of the rounding rules
 * would drift: one page would print `0.00 核` for an idle pod while the other printed
 * `12 m`.
 */

/**
 * CPU in the old console's shape: cores when at least one core, millicores below.
 *
 * A fixed two-decimal core value prints `0.00` for every idle workload, hiding the
 * difference between "almost nothing" and "a few millicores".
 */
export function formatCpuCores(cores: number, coreUnit: string): string {
  if (cores > 0 && cores < 1) return Math.round(cores * 1000) + ' m';
  return cores.toFixed(2) + ' ' + coreUnit;
}

/** Bytes with the binary prefixes the monitoring values use. */
export function formatMetricBytes(bytes: number): string {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = Math.max(0, bytes);
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return value.toFixed(index === 0 ? 0 : 2) + ' ' + units[index];
}
