import { createFileRoute, redirect } from '@tanstack/react-router';

/**
 * `…/clusters/$cluster/workloads` — 应用负载 菜单项的落点。
 *
 * 应用负载 在侧栏是一行、页内三个页签（部署 / 有状态副本集 / 守护进程集），所以这一行需要一个
 * 地址。它指向第一个页签，由页面顶部的页签条切换其余两个：侧栏保持两层的层级，读者又不必为
 * 「看有状态副本集」先记住一个 URL。
 *
 * 重定向而不是渲染页签条：页签条由集群布局按 registry 里的 `tabGroupKey` 生成，这里再渲染一份
 * 就会有两处定义同一组页签。
 */
export const Route = createFileRoute('/kube-frontend/clusters/$cluster/workloads/')({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/kube-frontend/clusters/$cluster/deployments',
      params: { cluster: params.cluster },
      replace: true,
    });
  },
});
