import { withoutSecrets } from '@semantic-cucumber/system/internal';
import { identityOf, type PickledScenario } from '../../vocabulary/scenario-identity';
import { unobservedLog } from '../observation/closing/unobserved-log';

interface ScenarioChannels {
  watchAll(ofFamily: (family: string) => boolean): Promise<void>;
  refusalsOf(ofFamily: (family: string) => boolean): readonly ChannelRefusal[];
}

/** A channel the application refused to open, by the view that reads it. */
export interface ChannelRefusal {
  readonly system: string;
  readonly cause: string;
}

/** Opens the scenario's channels. A refused one does not stop the scenario: the run keeps it, and says it at its end. */
export async function openScenarioChannels(channels: ScenarioChannels, ofFamily: (family: string) => boolean, step: PickledScenario): Promise<void> {
  await channels.watchAll(ofFamily);
  unobservedLog.record(identityOf(step), channels.refusalsOf(ofFamily).map(({ system, cause }) => ({ reason: 'channelRefused' as const, system, cause: withoutSecrets(cause) })));
}
