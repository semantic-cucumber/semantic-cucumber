import { markedLine } from '../../../support/run-stream';
import type { MessageKey, Translate } from '../../../i18n';
import type { EnvironmentPlan, StoppedSession } from './environment-reuse';
import { IDLE_MINUTES } from './kept-environment';

export type EnvironmentAnnouncement =
  | { readonly environment: 'cold'; readonly label: string; readonly message: string }
  | { readonly environment: 'reused'; readonly startedAt: number; readonly label: string; readonly message: string }
  | { readonly environment: 'restarted'; readonly cause: Exclude<StoppedSession['cause'], 'oneAtATime'>; readonly label: string; readonly message: string }
  | { readonly environment: 'kept'; readonly name: string; readonly sessionFile: string; readonly idleMinutes: number; readonly message: string };

/** One line on the live channel: an IDE tells from it whether the run waits for minutes, never from the console. */
export function environmentEvent(announcement: EnvironmentAnnouncement): string {
  return markedLine('environment', announcement);
}

/** What the run does with the environment, in the user's language: the IDE shows the label beside the scenario, the sentence on hover. */
export function environmentAnnouncement(plan: EnvironmentPlan, translate: Translate<MessageKey>, now: number): EnvironmentAnnouncement {
  if (plan.kind === 'reuse') {
    const minutes = Math.max(0, Math.round((now - plan.session.startedAt) / 60_000));
    return { environment: 'reused', startedAt: plan.session.startedAt, label: translate('run.envLabel.reused'), message: translate('run.envReused', { minutes }) };
  }
  const cause = plan.stopped?.cause;
  if (cause === undefined || cause === 'oneAtATime') return { environment: 'cold', label: translate('run.envLabel.cold'), message: translate('run.envCold') };
  return {
    environment: 'restarted',
    cause,
    label: translate('run.envLabel.restarted'),
    message: translate(`run.envStopped.${cause}` as MessageKey, { project: plan.stopped?.project ?? '' }),
  };
}

export function keptAnnouncement(kept: { readonly name: string; readonly sessionFile: string }, translate: Translate<MessageKey>): EnvironmentAnnouncement {
  return { environment: 'kept', ...kept, idleMinutes: IDLE_MINUTES, message: translate('run.envKeptAfterRun', { minutes: IDLE_MINUTES }) };
}
