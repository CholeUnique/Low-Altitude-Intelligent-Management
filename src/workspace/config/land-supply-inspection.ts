import { createSceneWorkspaceConfig } from './common'

/**
 * 土地供后巡查与履约分析。
 *
 * 与复垦共用同一套监测流程（范围 → 时间节点 → 自动拉取 → 补拉/暂停 → 工作台），
 * 只监管的数据对象不同（各自 topicCode 下的地块范围）。
 * 供地合同、开工/竣工里程碑等字段需后端补充接口，缺失处明确标注、不填演示值。
 */
export const landSupplyInspectionConfig = createSceneWorkspaceConfig(
  'land-supply-inspection',
  '土地供后巡查与履约分析',
  [
    { key: 'supply-project-matching', name: '项目匹配', shortName: '项目匹配', description: '关联供地项目、地块范围与巡查影像', component: 'SupplyProjectMatching' },
    { key: 'supply-performance-analysis', name: '履约分析', shortName: '履约分析', description: '核对开工、竣工时间与合同履约情况', component: 'SupplyPerformance' },
    { key: 'supply-inspection-dispatch', name: '核查下发', shortName: '核查下发', description: '对进度偏差地块下发现场核查' },
    { key: 'supply-on-site-verification', name: '现场核查', shortName: '现场核查', description: '现场核实建设进度与用地现状，上传影像' },
    { key: 'supply-disposal-archive', name: '处置归档', shortName: '处置归档', description: '记录处置结果并形成履约档案' },
  ],
)
