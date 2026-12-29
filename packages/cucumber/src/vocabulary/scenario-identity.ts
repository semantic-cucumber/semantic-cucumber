/**
 * Where a scenario is written, and the name it runs under. Two scenarios may share a name — two
 * `Rule:` of one file, or the rows of an outline whose title holds no placeholder — so the name
 * alone joins their results into one; the line tells them apart, as it does for Cucumber.
 */
export interface ScenarioIdentity {
  readonly feature: string;
  readonly scenario: string;
  /** The line of the scenario, or of its `Examples` row for an outline case. */
  readonly line: number;
}

/**
 * The key that joins a scenario across the analysis, the run and the report. The file's folder and
 * name only: the analysis and the run do not agree on the rest of the path. The name alone joined
 * two files of one name in two folders, their steps added up. The scenario's name stays
 * in the key, after the last separator, so that a reader can show it and a way variant — same file,
 * same line — stays apart.
 *
 * It holds within one run: a line added above moves it, and the line of an example row with it. A scenario followed
 * from one run to the next is told by its feature, its `Rule`, its name and the patterns its steps play, which a model
 * file keeps apart.
 */
export function scenarioKey(feature: string, line: number, scenario: string): string {
  return `${keyedFeature(feature)}:${line}|${scenario}`;
}

/** The key a scenario's run is filed under: the one its model gives, or its file name and name in a model frozen before. */
export function runKeyOf(scenario: { readonly key?: string; readonly feature?: string; readonly scenario?: string }): string {
  const feature = scenario.feature ?? '';
  return scenario.key || `${feature.split('/').pop() || feature}|${scenario.scenario ?? ''}`;
}

/** The line a scenario of a model is played at: its example row's for an outline, which the model files under its heading's line. */
export function playedLineOf(scenario: { readonly key?: string; readonly line: number }): number {
  const keyed = /^[^|]*:(\d+)\|/.exec(scenario.key ?? '');
  return keyed === null ? scenario.line : Number(keyed[1]);
}

/**
 * The name the runtime gives a case of a scenario, so that the run joins it: Cucumber substitutes the example values
 * into a title that holds placeholders. A title without any stays the same for every row, so the row's cells tell the
 * cases apart.
 */
export function playedScenarioName(title: string, row?: { readonly cells: readonly string[]; readonly values: ReadonlyMap<string, string> }): string {
  if (row === undefined) return title;
  const substituted = withExampleValues(title, row.values);
  return substituted === title ? `${title} [${row.cells.join(', ')}]` : substituted;
}

/** A text of an outline as a row plays it: each `<column>` the row holds takes its value. */
export function withExampleValues(text: string, values: ReadonlyMap<string, string>): string {
  if (values.size === 0) return text;
  return text.replace(/<([^<>]+)>/g, (placeholder, column: string) => values.get(column) ?? placeholder);
}

function keyedFeature(feature: string): string {
  return feature.split(/[\\/]/).filter((part) => part !== '').slice(-2).join('/');
}

/** The parts of a Gherkin document a pickle points into. */
interface LocatedNode {
  readonly id: string;
  readonly location: { readonly line: number };
}

interface ScenarioNode extends LocatedNode {
  readonly examples?: readonly { readonly tableBody?: readonly LocatedNode[] }[];
}

interface FeatureChild {
  readonly scenario?: ScenarioNode;
  readonly rule?: { readonly children?: readonly { readonly scenario?: ScenarioNode }[] };
}

export interface PickledScenario {
  readonly gherkinDocument?: { readonly feature?: { readonly children?: readonly FeatureChild[] } };
  readonly pickle?: {
    readonly name?: string;
    readonly uri?: string;
    readonly astNodeIds?: readonly string[];
    readonly location?: { readonly line: number };
  };
}

/**
 * The identity of the scenario Cucumber is about to run. Recent Cucumber versions locate the
 * pickle themselves; older ones only give the ids of its nodes, the last being the `Examples` row
 * of an outline case.
 */
export function identityOf(parameter: PickledScenario): ScenarioIdentity {
  return {
    // Cucumber gives a path relative to the project, with `\` on Windows: the trace must match the model's.
    feature: (parameter.pickle?.uri ?? '').replace(/\\/g, '/'),
    scenario: parameter.pickle?.name ?? '',
    line: parameter.pickle?.location?.line ?? nodeLine(parameter),
  };
}

function nodeLine(parameter: PickledScenario): number {
  const id = parameter.pickle?.astNodeIds?.at(-1);
  if (id === undefined) return 0;
  return locatedNodes(parameter.gherkinDocument?.feature?.children ?? []).find((node) => node.id === id)?.location.line ?? 0;
}

function locatedNodes(children: readonly FeatureChild[]): LocatedNode[] {
  const scenarios = children.flatMap((child) => [
    ...(child.scenario === undefined ? [] : [child.scenario]),
    ...(child.rule?.children ?? []).flatMap((ruleChild) => (ruleChild.scenario === undefined ? [] : [ruleChild.scenario])),
  ]);
  return scenarios.flatMap((scenario) => [
    scenario,
    ...(scenario.examples ?? []).flatMap((examples) => examples.tableBody ?? []),
  ]);
}
