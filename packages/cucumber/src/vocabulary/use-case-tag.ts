const PREFIX = '@use-case:';

export type UseCaseTagReading =
  | { readonly kind: 'none' }
  | { readonly kind: 'named'; readonly name: string; readonly line: number }
  | { readonly kind: 'conflict'; readonly names: readonly string[]; readonly line: number };

interface Tag {
  readonly name: string;
  readonly location: { readonly line: number };
}

interface Tagged {
  readonly tags?: readonly Tag[];
}

interface ScenarioNode extends Tagged {
  readonly id: string;
  readonly examples?: readonly (Tagged & { readonly tableBody?: readonly { readonly id: string }[] })[];
}

interface FeatureChild {
  readonly scenario?: ScenarioNode;
  readonly rule?: Tagged & { readonly children?: readonly { readonly scenario?: ScenarioNode }[] };
}

/** The parts of a Gherkin document that carry the tags of a scenario. */
export interface TaggedDocument {
  readonly feature?: Tagged & { readonly children?: readonly FeatureChild[] };
}

/**
 * The use case the scenario of `astNodeIds` (its scenario, then its Examples row) tests. The most specific level
 * that names one wins: Examples, scenario, rule, feature.
 */
export function useCaseTagOf(document: TaggedDocument | undefined, astNodeIds: readonly string[]): UseCaseTagReading {
  const levels = tagLevelsOf(document, astNodeIds);
  for (const level of levels.reverse()) {
    const named = (level.tags ?? []).filter((tag) => tag.name.startsWith(PREFIX));
    if (named.length === 0) continue;
    const names = [...new Set(named.map((tag) => tag.name.slice(PREFIX.length)))].sort();
    const line = named[0]!.location.line;
    return names.length === 1 ? { kind: 'named', name: names[0]!, line } : { kind: 'conflict', names, line };
  }
  return { kind: 'none' };
}

function tagLevelsOf(document: TaggedDocument | undefined, [scenarioId, rowId]: readonly string[]): Tagged[] {
  const feature = document?.feature;
  for (const child of feature?.children ?? []) {
    if (child.scenario !== undefined && child.scenario.id === scenarioId) return [feature!, ...scenarioLevels(child.scenario, rowId)];
    const scenario = child.rule?.children?.find((ruleChild) => ruleChild.scenario?.id === scenarioId)?.scenario;
    if (scenario !== undefined) return [feature!, child.rule!, ...scenarioLevels(scenario, rowId)];
  }
  return [];
}

function scenarioLevels(scenario: ScenarioNode, rowId: string | undefined): Tagged[] {
  const examples = scenario.examples?.find((block) => block.tableBody?.some((row) => row.id === rowId));
  return examples === undefined ? [scenario] : [scenario, examples];
}
