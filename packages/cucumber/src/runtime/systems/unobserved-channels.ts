import type { MessageKey, Translate } from '../../i18n';
import type { StepOfScenario } from '../steps/first-step';

export interface UnobservedChannel {
  readonly scenario: string;
  readonly reason: string;
}

interface ScenarioChannels {
  watchAll(ofFamily: (family: string) => boolean): Promise<void>;
  refusalOf(ofFamily: (family: string) => boolean): string | undefined;
}

// Kept on the global object: the hook and the end of the run may load two copies of this module.
const STORE = Symbol.for('@semantic-cucumber/unobserved-channels');

// By scenario: a retried scenario is one scenario, judged by its last attempt.
function unobservedChannels(): Map<string, UnobservedChannel> {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE] ??= new Map<string, UnobservedChannel>()) as Map<string, UnobservedChannel>;
}

/** Opens the scenario's channels. A refused one does not stop the scenario: it is kept for the end of the run to say. */
export async function openScenarioChannels(channels: ScenarioChannels, ofFamily: (family: string) => boolean, step: StepOfScenario): Promise<void> {
  await channels.watchAll(ofFamily);
  const refusal = channels.refusalOf(ofFamily);
  const scenario = step.pickle?.id ?? '';
  if (refusal === undefined) unobservedChannels().delete(scenario);
  else unobservedChannels().set(scenario, { scenario: step.pickle?.name ?? '', reason: refusal });
}

export function unobservedChannelsNotice(translate: Translate<MessageKey>): string {
  return formatUnobservedChannels([...unobservedChannels().values()], translate);
}

/** The end-of-run notice on scenarios played without their push channel: the first refusal says why, once. */
export function formatUnobservedChannels(unobserved: readonly UnobservedChannel[], translate: Translate<MessageKey>): string {
  const [first] = unobserved;
  if (first === undefined) return '';
  const names = unobserved.slice(0, LISTED).map((channel) => channel.scenario).join(', ');
  const more = unobserved.length > LISTED ? ', …' : '';
  return `\n${translate('effects.channelUnobserved', { count: unobserved.length, scenarios: `${names}${more}`, reason: first.reason })}`;
}

const LISTED = 3;
