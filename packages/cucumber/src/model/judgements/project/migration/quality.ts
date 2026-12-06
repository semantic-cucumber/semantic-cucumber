import type { ActorKind } from '../../../../analysis/declarations/actor-kinds';
import type { ScenarioEntry } from '../../../facts/project/scenarios';
import { shownPercent } from '../coverage/percent';
import type { JudgedCorpus } from './incomplete-scenarios';

export interface DomainQuality {
  readonly domain: string;
  readonly percent: number;
  readonly scenarios: number;
}

export interface Quality {
  /** Global semantic quality, 0–100. */
  readonly percent: number;
  readonly scenarios: number;
  /** Scenarios the analysis could model nothing of (level 0). */
  readonly withoutModel: number;
  readonly byDomain: readonly DomainQuality[];
}

const HTTP_VERB = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/;

/**
 * A scenario is rated on what it can have, so that a scenario fully modelled reaches the top whatever plays it: an
 * event has neither an actor nor a result, and a front captures no status, so no result either.
 */
export function scenarioMigrationLevel(
  scenario: ScenarioEntry,
  actorKinds: Readonly<Record<string, ActorKind>>,
  corpus: JudgedCorpus,
): number {
  const namedAction = scenario.actions.some((action) => !HTTP_VERB.test(action)) ? 1 : 0;
  const actor = actorScore(scenario, actorKinds);
  const outcome = scenario.outcomes.length > 0 ? 1 : 0;
  const depth = scenario.steps > 0 ? scenario.semanticSteps / scenario.steps : 0;
  const blackBox =
    scenario.inputs.length + scenario.effects.length + scenario.absences.length > 0 ? 1 : 0;

  // An event triggers it: no actor performs it, no response comes back, so neither can be missing.
  if ((scenario.events ?? []).length > 0) return (5 * (3 * namedAction + 2 * depth + 1 * blackBox)) / 6;
  if (corpus.front) return (5 * (3 * namedAction + 2 * actor + 2 * depth + 1 * blackBox)) / 8;
  // Weighted toward what adds the most value: a named action first.
  return (5 * (3 * namedAction + 2 * actor + 2 * outcome + 2 * depth + 1 * blackBox)) / 10;
}

function actorScore(
  scenario: ScenarioEntry,
  actorKinds: Readonly<Record<string, ActorKind>>,
): number {
  if (scenario.actors.length === 0) return 0;
  const classified = scenario.actors.filter((actor) => actorKinds?.[actor] !== undefined).length;
  return classified / scenario.actors.length;
}

export function buildQuality(
  scenarios: readonly ScenarioEntry[],
  actorKinds: Readonly<Record<string, ActorKind>>,
  corpus: JudgedCorpus,
): Quality {
  const levels = scenarios.map((scenario) => scenarioMigrationLevel(scenario, actorKinds, corpus));
  const toPercent = (values: readonly number[]): number =>
    values.length === 0 ? 0 : shownPercent((values.reduce((sum, value) => sum + value, 0) / values.length / 5) * 100);

  const byDomainLevels = new Map<string, number[]>();
  scenarios.forEach((scenario, index) => {
    const list = byDomainLevels.get(scenario.domain) ?? [];
    list.push(levels[index] ?? 0);
    byDomainLevels.set(scenario.domain, list);
  });

  const byDomain = [...byDomainLevels]
    .map(([domain, domainLevels]) => ({
      domain,
      percent: toPercent(domainLevels),
      scenarios: domainLevels.length,
    }))
    // Highest score first.
    .sort((a, b) => b.percent - a.percent || a.domain.localeCompare(b.domain));

  return {
    percent: toPercent(levels),
    scenarios: scenarios.length,
    withoutModel: levels.filter((level) => level === 0).length,
    byDomain,
  };
}
