import type { ReportModel } from '../../judgements/project/model';
import { measuredEffectsOf } from '../run/measured-effects';
import { typeFieldOf } from './cross-service';

export type PublishedEffect = { readonly system: string; readonly samples: readonly string[] };

type PublishingRun = {
  readonly observedEffects?: readonly PublishedEffect[];
  readonly silentEffects?: readonly PublishedEffect[];
  readonly otherReactions?: readonly PublishedEffect[];
  readonly effectsWhileNotMigrated?: readonly PublishedEffect[];
  readonly receivedEvents?: readonly { readonly id: string }[];
};

/** A push is named after the channel its emitter declares (`live:mute`), or `push:` / `ws:` in a model of before. */
export function isPushOf(producer: ReportModel): (system: string) => boolean {
  const channels = (producer.systems ?? []).filter((system) => system.family === 'push').map((system) => `${system.name}:`);
  return (system) => ['push:', 'ws:', ...channels].some((prefix) => system.startsWith(prefix));
}

export function publishedEffectsOf(producer: ReportModel): PublishedEffect[] {
  const isPush = isPushOf(producer);
  return Object.values(producer.execution?.byScenario ?? {}).flatMap((run) => publishedEffectsOfRun(run, isPush));
}

/**
 * What a scenario's run published, asserted or not, attributed to a use case or not, as the map counts what a service
 * emits: the map tells the services, never the use cases.
 */
export function publishedEffectsOfRun(run: PublishingRun, isPush: (system: string) => boolean): PublishedEffect[] {
  return [...attributedPublishedEffectsOf(run, isPush), ...unattributedPublishedEffectsOf(run, isPush)];
}

/** What the act published: of a scenario not migrated yet, its pushes alone, since a former step may have published on a bus itself. */
export function attributedPublishedEffectsOf(run: PublishingRun, isPush: (system: string) => boolean): PublishedEffect[] {
  return [...measuredEffectsOf(run), ...(run.effectsWhileNotMigrated ?? []).filter((effect) => isPush(effect.system))];
}

/**
 * What the run saw published that it could attribute to no use case: the other reactions. The suite delivers itself the
 * event that triggers a scenario, and a topic watched as a bus sees it go by: that event is no emission of the service.
 */
export function unattributedPublishedEffectsOf(run: PublishingRun, isPush: (system: string) => boolean): PublishedEffect[] {
  const delivered = new Set((run.receivedEvents ?? []).map((event) => event.id));
  return (run.otherReactions ?? []).flatMap((effect) => {
    if (isPush(effect.system)) return delivered.has(effect.system.split(':').pop() ?? '') ? [] : [effect];
    const samples = effect.samples.filter((sample) => !delivered.has(typeFieldOf(sample) ?? ''));
    return samples.length === 0 ? [] : [{ ...effect, samples }];
  });
}
