import type { RunFileConfig } from './schema/run-config-schema';
import fs from 'node:fs';
import path from 'node:path';
import { AstBuilder, compile, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator, type GherkinDocument } from '@cucumber/messages';
import { variantName } from './variant-names';

/** A scenario as the run will play it: where it is written, and the text of every step it runs. */
export interface ScenarioSteps {
  readonly uri: string;
  readonly line: number;
  readonly steps: readonly string[];
}

/** A step definition that declares ways, and how Cucumber matches it. */
export interface WayDefinition {
  readonly ways: readonly string[];
  readonly matches: (text: string) => boolean;
}

/** One extra execution: the scenario at `uri:line`, replayed with `way`. */
export interface WayVariant {
  readonly uri: string;
  readonly line: number;
  readonly way: string;
}

/**
 * The scenarios of a feature file, with the steps each plays — background included, outline
 * examples substituted, as Cucumber's own compiler produces them.
 */
export function scenariosOf(uri: string, source: string): ScenarioSteps[] {
  const newId = IdGenerator.incrementing();
  const document = new Parser(new AstBuilder(newId), new GherkinClassicTokenMatcher()).parse(source);
  const lineOf = scenarioLines(document);
  const byScenario = new Map<string, Set<string>>();
  for (const pickle of compile(document, uri, newId)) {
    const scenarioId = pickle.astNodeIds[0] ?? '';
    const steps = byScenario.get(scenarioId) ?? new Set<string>();
    for (const step of pickle.steps) steps.add(step.text);
    byScenario.set(scenarioId, steps);
  }
  return [...byScenario].map(([id, steps]) => ({ uri, line: lineOf.get(id) ?? 0, steps: [...steps] }));
}

function scenarioLines(document: GherkinDocument): Map<string, number> {
  const lines = new Map<string, number>();
  for (const child of document.feature?.children ?? []) {
    if (child.scenario !== undefined) lines.set(child.scenario.id, child.scenario.location.line);
    for (const ruleChild of child.rule?.children ?? []) {
      if (ruleChild.scenario !== undefined) lines.set(ruleChild.scenario.id, ruleChild.scenario.location.line);
    }
  }
  return lines;
}

/**
 * The scenarios the run will actually play — its paths, tags and names already applied by
 * Cucumber's plan. A planned pickle points at its scenario, or below it for an outline example.
 */
export function scenariosInPlan(
  scenarios: readonly ScenarioSteps[],
  planned: readonly { readonly uri: string; readonly line: number }[],
): ScenarioSteps[] {
  return scenarios.filter((scenario) => {
    const next = Math.min(
      ...scenarios.filter((other) => other.uri === scenario.uri && other.line > scenario.line).map((other) => other.line),
    );
    return planned.some((pickle) => pickle.uri === scenario.uri && pickle.line >= scenario.line && pickle.line < next);
  });
}

/**
 * What the ways of doing prove. `coverage` — the default — proves every way works: each scenario
 * keeps its default way, and every other way runs once more, in the first scenario of the corpus
 * that uses its step and expects no refusal. `exhaustive` proves the ways interchangeable everywhere: every other way runs
 * in every scenario that uses its step. Never chosen by trying: a way failing in its scenario is a
 * failure, not a reason to pick the next one.
 */
export type WayPlan = NonNullable<RunFileConfig['ways']>;

/**
 * The variants a plan adds to the run. A label shared by two steps of the same scenario is one way
 * of doing, played by both in the same variant.
 */
export function planWayVariants(
  scenarios: readonly ScenarioSteps[],
  definitions: readonly WayDefinition[],
  plan: WayPlan = 'coverage',
  expectsRefusal: (scenario: ScenarioSteps) => boolean = () => false,
): WayVariant[] {
  const inCorpusOrder = [...scenarios].sort((a, b) => a.uri.localeCompare(b.uri) || a.line - b.line);
  const planned = new Map<string, WayVariant>();
  const add = (scenario: ScenarioSteps, way: string): void => {
    planned.set(`${scenario.uri}:${scenario.line}:${way}`, { uri: scenario.uri, line: scenario.line, way });
  };
  for (const definition of definitions) {
    const using = inCorpusOrder.filter((scenario) => scenario.steps.some((step) => definition.matches(step)));
    for (const scenario of scenariosReplaying(using, plan, expectsRefusal)) for (const way of definition.ways) add(scenario, way);
  }
  return [...planned.values()].sort((a, b) => a.uri.localeCompare(b.uri) || a.line - b.line);
}

function scenariosReplaying(using: readonly ScenarioSteps[], plan: WayPlan, expectsRefusal: (scenario: ScenarioSteps) => boolean): readonly ScenarioSteps[] {
  if (plan === 'exhaustive') return using;
  // A refused When stops before its end: replayed there, a way would prove nothing.
  const chosen = using.find((scenario) => !expectsRefusal(scenario)) ?? using[0];
  return chosen === undefined ? [] : [chosen];
}

/** The feature source with the scenario at `line` renamed as its variant playing `way`. */
export function renameScenario(source: string, line: number, way: string): string {
  const lines = source.split('\n');
  const heading = lines[line - 1];
  const named = heading === undefined ? null : /^(\s*[^:]+:)(\s*)(.*?)(\s*)$/.exec(heading);
  if (named === null) throw new Error(`No scenario at line ${line}: the "via ${way}" variant cannot be written.`);
  lines[line - 1] = `${named[1]}${named[2] || ' '}${variantName(named[3] ?? '', way)}`;
  return lines.join('\n');
}

/**
 * Writes one feature file per variant, each alone under a folder of its own so that its folder and
 * name stay the original's — the report keys a scenario by them. Returns the `file:line` Cucumber runs.
 */
export function writeWayVariants(
  variants: readonly WayVariant[],
  readSource: (uri: string) => string,
  directory: string,
): string[] {
  return variants.map((variant, index) => {
    const target = path.join(directory, String(index), path.basename(path.dirname(variant.uri)), path.basename(variant.uri));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, renameScenario(readSource(variant.uri), variant.line, variant.way));
    return `${target}:${variant.line}`;
  });
}
