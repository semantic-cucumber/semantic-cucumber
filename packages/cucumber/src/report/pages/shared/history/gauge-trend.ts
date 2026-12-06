import type { GaugeKey, GaugeTrend, HomeTrends } from '../../../../workspace/history/trends/home-trends';
import type { ProjectGauge } from '../../../../model/judgements/project/project-glance';

/** A gauge's recent curve; none for a front's measures, which the history does not keep yet. */
export function trendOfGauge(trends: HomeTrends | undefined, key: ProjectGauge['key']): GaugeTrend | undefined {
  return keptInHistory(key) ? trends?.gauges[key] : undefined;
}

function keptInHistory(key: ProjectGauge['key']): key is GaugeKey {
  return key === 'cases' || key === 'routes' || key === 'quality' || key === 'semantic';
}
