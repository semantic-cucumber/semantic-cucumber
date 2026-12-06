import type { ProjectGauge, ProjectGlance } from '../project/project-glance';
import { percentOf, shownPercent } from '../project/coverage/percent';

/** An application's gauges and counts, from its services' glances. */
export interface ApplicationGlance {
  readonly services: number;
  readonly scenarios: number;
  /** The services whose last run failed, by name. */
  readonly failing: readonly string[];
  readonly gauges: readonly ProjectGauge[];
}

/** A service as the application reads it: its name, and what its last run froze, if it ran. */
export interface ServiceGlance {
  readonly name: string;
  readonly glance?: ProjectGlance;
}

/**
 * The application's gauges, each the ratio of its services' sums — the cases all of them cover over the cases all
 * of them expect —, never a mean of percentages, which would give a service of 3 actions the weight of one of 40.
 * The migration, a mean of scenario levels, is weighed by each service's scenarios of one act. A gauge no service measures is
 * left out.
 */
export function applicationGlanceOf(services: readonly ServiceGlance[]): ApplicationGlance {
  const glances = services.flatMap((service) => (service.glance === undefined ? [] : [service.glance]));
  const gauges: ProjectGauge[] = [];
  // Each family on its own: the cases of the back and the actions of a front are not one population.
  for (const key of ['cases', 'routes', 'actions', 'rights'] as const) {
    const measured = glances.flatMap((glance) => glance.gauges.filter((gauge) => gauge.key === key && gauge.covered !== undefined && gauge.total !== undefined));
    const covered = measured.reduce((sum, gauge) => sum + (gauge.covered ?? 0), 0);
    const total = measured.reduce((sum, gauge) => sum + (gauge.total ?? 0), 0);
    if (total > 0) gauges.push({ key, percent: percentOf(covered, total), covered, total });
  }
  const weighed = glances.flatMap((glance) => {
    const quality = glance.gauges.find((gauge) => gauge.key === 'quality');
    const weight = glance.scenariosWithOneAct;
    return quality === undefined || weight === undefined || weight === 0 ? [] : [{ percent: quality.percent, scenarios: weight }];
  });
  const weight = weighed.reduce((sum, entry) => sum + entry.scenarios, 0);
  if (weight > 0) gauges.push({ key: 'quality', percent: shownPercent(weighed.reduce((sum, entry) => sum + entry.percent * entry.scenarios, 0) / weight) });
  return {
    services: services.length,
    scenarios: glances.reduce((sum, glance) => sum + (glance.scenarios ?? 0), 0),
    failing: services.filter((service) => (service.glance?.run?.failingTheRun ?? 0) > 0).map((service) => service.name),
    gauges,
  };
}
