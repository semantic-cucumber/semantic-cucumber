import type { SystemFamily } from '../../../analysis/declarations/families';
import { emittedEventIds, typeFieldOf } from '../../facts/project/cross-service';
import type { ScenarioRun } from '../../facts/run/execution';
import { publishedEffectsOfRun } from '../../facts/project/published-effects';

interface MeasuredEffect {
  readonly system: string;
  readonly samples: readonly string[];
}

/**
 * The service's output is measured from the run, not declared by the producer: signals on an event bus or a
 * push socket. A push is a link of the chain like an event — only joinability unites them here,
 * not their nature. The run names the driver's observable (`kafka:order`) and the analysis the system
 * (`bus:order`): they join by topic, the part after `:`.
 */
export class EmittedSignals {
  private readonly eventTopics: ReadonlySet<string>;
  private readonly pushSystems: readonly string[];

  constructor(families: readonly SystemFamily[]) {
    // A view's journals are named after its topics; a view whose topics the analysis could not read keeps its name.
    this.eventTopics = new Set(families.filter((family) => family.family === 'event').flatMap((family) => family.topics ?? [topicOf(family.system)]));
    // A subject is named after its push system (`push:client:stockLevelsUpdated`), or `ws:<subject>` without one.
    this.pushSystems = families.filter((family) => family.family === 'push').map((family) => `${family.system}:`);
  }

  /**
   * A bus event carries its id in the payload's `type`. A push carries it in its subject: socket.io overwrites
   * `type` with « data ». `isEventBus` stays strict: widening it would change how reactions are classified.
   */
  readonly emittedFrom = (effect: MeasuredEffect): readonly string[] => {
    if (this.isPush(effect.system)) return [topicOf(effect.system)];
    if (this.isEventBus(effect.system)) {
      return effect.samples.map(typeFieldOf).filter((id): id is string => id !== undefined);
    }
    return [];
  };

  /** The event ids the run saw the service emit. */
  emittedEventsOf(runs: readonly ScenarioRun[]): string[] {
    return emittedEventIds(
      runs.flatMap((run) => publishedEffectsOfRun(run, (system) => this.isPush(system))),
      this.emittedFrom,
    );
  }

  private isEventBus(system: string): boolean {
    return this.eventTopics.has(topicOf(system));
  }

  private isPush(system: string): boolean {
    return system.startsWith('ws:') || this.pushSystems.some((prefix) => system.startsWith(prefix));
  }
}

function topicOf(system: string): string {
  return system.split(':').pop() ?? system;
}
