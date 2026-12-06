import type { ProjectView } from '../../server/project-site';

/** The console says a run of part of the suite wrote its page over the complete run's: its address shows that page. */
export function viewServedAfterRun(playedPart: boolean): ProjectView {
  return playedPart ? 'partial' : 'report';
}
