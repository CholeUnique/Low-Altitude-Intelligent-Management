/** Defaults are drafts only: existing server nodes and photos are never changed implicitly. */
export function defaultMonitorNodes(sceneCode?: string): Array<{ name: string; time: string }> {
  const names = sceneCode === 'LAND_RECLAMATION_SUPERVISE'
    ? ['立项前', '施工中', '验收', '维护']
    : ['监测节点 1', '监测节点 2', '监测节点 3', '监测节点 4']
  return names.map(name => ({ name, time: '' }))
}
