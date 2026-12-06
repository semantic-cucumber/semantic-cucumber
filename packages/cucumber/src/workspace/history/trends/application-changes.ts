import type { MeasuredPoint } from './home-trends';
import type { Ratio, SnapshotMeasures } from './project-snapshot';
import { pointsBetween, shownPercent } from '../../../model/judgements/project/coverage/percent';

/** A measure an application's change is told of. */
export type ChangedMeasure = 'scenarios' | 'cases' | 'routes' | 'quality';

/**
 * How far an application moved since `start`, a service's arrival left out: each service counts from where it stood
 * when the window opened, or from its first value of the measure when it took it later, and up to its last value. The
 * end is the application's gauge; the start is that gauge, had every service been there with its first value.
 */
export function applicationChangeOf(lines: readonly (readonly MeasuredPoint[])[], start: string, measure: ChangedMeasure): number | undefined {
  const ends = lines.flatMap((line) => {
    const last = line.at(-1);
    if (last === undefined || valueOf(last.measures, measure) === undefined) return [];
    const measured = line.filter((point) => valueOf(point.measures, measure) !== undefined);
    const from = measured.filter((point) => point.at <= start).at(-1) ?? measured[0]!;
    return [{ from: from.measures, to: last.measures }];
  });
  if (ends.length === 0) return undefined;
  const before = summed(ends.map((end) => end.from), measure);
  const after = summed(ends.map((end) => end.to), measure);
  return measure === 'scenarios' ? after - before : pointsBetween(shownPercent(before), shownPercent(after));
}

function valueOf(measures: SnapshotMeasures, measure: ChangedMeasure): number | Ratio | undefined {
  if (measure === 'scenarios') return measures.scenarios;
  if (measure === 'quality') return measures.semanticPercent;
  const ratio = measures[measure];
  return ratio === undefined || ratio.total === 0 ? undefined : ratio;
}

/** The application's value of a measure over some services, by the rule of its gauges. */
function summed(measures: readonly SnapshotMeasures[], measure: ChangedMeasure): number {
  const scenarios = measures.reduce((sum, service) => sum + service.scenarios, 0);
  if (measure === 'scenarios') return scenarios;
  if (measure === 'quality') return scenarios === 0 ? 0 : measures.reduce((sum, service) => sum + service.semanticPercent * service.scenarios, 0) / scenarios;
  const ratios = measures.map((service) => service[measure]!);
  const total = ratios.reduce((sum, ratio) => sum + ratio.total, 0);
  return (100 * ratios.reduce((sum, ratio) => sum + ratio.covered, 0)) / total;
}
