import { Instant } from '@semantic-cucumber/system';
import { scenarioTimeline } from './scenario-timeline';

/**
 * The scenario's now, for code: written by a Given, it is that moment; expected by a Then, it is met by a date written
 * between the start of the When and the reading, as the cell `now` is. Read within a step, since the scenario is known
 * there only.
 */
export function now(): Instant {
  return new Instant(scenarioTimeline.reference().scenarioNow.getTime(), 'now', 'now');
}
