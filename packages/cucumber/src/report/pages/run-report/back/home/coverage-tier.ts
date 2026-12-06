import type { Tier } from './header/home-header-view';
import { COVERAGE_THRESHOLDS } from '../../../../../model/judgements/project/coverage/percent';

/** The level a coverage's colour tells, back and front gauges alike. */
export function coverageTier(percent: number): Tier {
  return percent < COVERAGE_THRESHOLDS.mid ? 'low' : percent < COVERAGE_THRESHOLDS.high ? 'mid' : 'high';
}
