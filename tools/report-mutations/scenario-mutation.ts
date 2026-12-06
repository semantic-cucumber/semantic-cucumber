import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator, type Scenario, type Step } from '@cucumber/messages';

/** One change to a scenario's Gherkin; a step is named by its text, with or without its keyword. */
export type StepMutation =
  | { readonly kind: 'without'; readonly step: string }
  | { readonly kind: 'adding'; readonly step: string; readonly after?: string }
  | { readonly kind: 'replacing'; readonly step: string; readonly by: string };

/** A feature holding the scenario twice: as written (the control) and mutated. */
export interface MutatedFeature {
  readonly text: string;
  readonly controlName: string;
  readonly mutantName: string;
}

/** A feature whose scenario is mutated where it stands, for a run of the whole suite. */
export interface MutatedInPlace {
  readonly text: string;
  readonly mutantName: string;
}

export class MutationError extends Error {}

const PRIMARY_KEYWORDS = new Set(['Context', 'Action', 'Outcome']);

export function controlNameOf(scenario: string, id: string): string {
  return `${scenario} [control ${id}]`;
}

export function mutantNameOf(scenario: string, id: string): string {
  return `${scenario} [mutant ${id}]`;
}

/**
 * The feature reduced to its header, its background, the scenario as written and the scenario mutated.
 * Both copies are renamed, so that each has its own key in the run, whatever the lines.
 */
export function mutateIntoPair(featureText: string, scenarioName: string, mutations: readonly StepMutation[], id: string): MutatedFeature {
  const feature = new ParsedFeature(featureText);
  const scenario = feature.scenarioNamed(scenarioName);
  const controlName = controlNameOf(scenarioName, id);
  const mutantName = mutantNameOf(scenarioName, id);
  const control = feature.renamed(scenario, controlName, feature.blockOf(scenario));
  const mutant = feature.renamed(scenario, mutantName, applyMutations(feature, scenario, mutations));

  const text = [...feature.header(), '', ...feature.backgroundBlock(), ...control, '', ...mutant, ''].join('\n');
  return { text, controlName, mutantName };
}

/** The whole feature with the scenario mutated where it is; every other scenario untouched. */
export function mutateInPlace(featureText: string, scenarioName: string, mutations: readonly StepMutation[], id: string): MutatedInPlace {
  const feature = new ParsedFeature(featureText);
  const scenario = feature.scenarioNamed(scenarioName);
  const mutantName = mutantNameOf(scenarioName, id);
  const mutant = feature.renamed(scenario, mutantName, applyMutations(feature, scenario, mutations));
  return { text: feature.replacingBlock(scenario, mutant).join('\n'), mutantName };
}

function applyMutations(feature: ParsedFeature, scenario: Scenario, mutations: readonly StepMutation[]): string[] {
  let steps = feature.stepBlocks(scenario);
  for (const mutation of mutations) steps = applyMutation(steps, mutation, scenario.name);
  return [...feature.scenarioHead(scenario), ...steps.flatMap((step) => step.lines)];
}

interface StepBlock {
  readonly keyword: string;
  readonly keywordType: string;
  readonly text: string;
  readonly lines: readonly string[];
}

function applyMutation(steps: readonly StepBlock[], mutation: StepMutation, scenario: string): StepBlock[] {
  switch (mutation.kind) {
    case 'without': {
      const index = indexOfStep(steps, mutation.step, scenario);
      return withoutStep(steps, index);
    }
    case 'replacing': {
      const index = indexOfStep(steps, mutation.step, scenario);
      const replaced = writtenStep(mutation.by, steps[index]!);
      return [...steps.slice(0, index), replaced, ...steps.slice(index + 1)];
    }
    case 'adding': {
      const position = mutation.after === undefined ? endOfContext(steps) : indexOfStep(steps, mutation.after, scenario) + 1;
      const added = writtenStep(mutation.step, steps[Math.max(position - 1, 0)] ?? steps[0]!);
      return [...steps.slice(0, position), added, ...steps.slice(position)];
    }
  }
}

/** Removing a `Then` must not turn the `And` after it into a step of the `When` before. */
function withoutStep(steps: readonly StepBlock[], index: number): StepBlock[] {
  const removed = steps[index]!;
  const next = steps[index + 1];
  const remaining = [...steps.slice(0, index), ...steps.slice(index + 1)];
  if (next === undefined || next.keywordType !== 'Conjunction' || !PRIMARY_KEYWORDS.has(removed.keywordType)) return remaining;

  const promoted: StepBlock = {
    ...next,
    keyword: removed.keyword,
    keywordType: removed.keywordType,
    lines: [next.lines[0]!.replace(next.keyword, removed.keyword), ...next.lines.slice(1)],
  };
  return remaining.map((step) => (step === next ? promoted : step));
}

/** After the last step of the setup; before the first step when the scenario has none. */
function endOfContext(steps: readonly StepBlock[]): number {
  let end = 0;
  let inContext = false;
  steps.forEach((step, index) => {
    if (step.keywordType === 'Context') inContext = true;
    else if (step.keywordType !== 'Conjunction') inContext = false;
    if (inContext) end = index + 1;
  });
  return end;
}

function writtenStep(written: string, besides: StepBlock): StepBlock {
  const keyword = /^(Given|When|Then|And|But)\s/.exec(written)?.[1];
  if (keyword === undefined) throw new MutationError(`A step to write starts with its keyword (Given, When, Then, And, But): "${written}".`);
  const indentation = /^\s*/.exec(besides.lines[0]!)?.[0] ?? '    ';
  return { keyword: `${keyword} `, keywordType: keywordTypeOf(keyword), text: written.slice(keyword.length + 1), lines: [`${indentation}${written}`] };
}

function keywordTypeOf(keyword: string): string {
  if (keyword === 'Given') return 'Context';
  if (keyword === 'When') return 'Action';
  if (keyword === 'Then') return 'Outcome';
  return 'Conjunction';
}

function indexOfStep(steps: readonly StepBlock[], named: string, scenario: string): number {
  const matches = steps.flatMap((step, index) => (`${step.keyword.trim()} ${step.text}` === named || step.text === named ? [index] : []));
  if (matches.length === 1) return matches[0]!;
  const listed = steps.map((step) => `  ${step.keyword.trim()} ${step.text}`).join('\n');
  const problem = matches.length === 0 ? 'has no step' : 'has several steps';
  throw new MutationError(`The scenario "${scenario}" ${problem} "${named}". Its steps:\n${listed}`);
}

/** A feature read once, cut along the lines Gherkin gives each part. */
class ParsedFeature {
  private readonly lines: readonly string[];
  private readonly scenarios: readonly Scenario[];
  private readonly starts: readonly number[];
  private readonly background: { readonly start: number; readonly end: number } | undefined;

  constructor(text: string) {
    this.lines = text.split('\n');
    const document = new Parser(new AstBuilder(IdGenerator.incrementing()), new GherkinClassicTokenMatcher()).parse(text);
    const feature = document.feature;
    if (feature === undefined) throw new MutationError('The file holds no feature.');
    if (feature.children.some((child) => child.rule !== undefined)) throw new MutationError('A feature with rules cannot be mutated yet.');

    this.starts = feature.children.map((child) => {
      const part = child.scenario ?? child.background!;
      const tagLines = child.scenario?.tags.map((tag) => tag.location.line) ?? [];
      return Math.min(part.location.line, ...tagLines) - 1;
    });
    this.scenarios = feature.children.flatMap((child) => (child.scenario === undefined ? [] : [child.scenario]));
    const backgroundIndex = feature.children.findIndex((child) => child.background !== undefined);
    this.background = backgroundIndex === -1 ? undefined : { start: this.starts[backgroundIndex]!, end: this.endOf(backgroundIndex) };
  }

  scenarioNamed(name: string): Scenario {
    const found = this.scenarios.filter((scenario) => scenario.name === name);
    if (found.length !== 1) {
      const listed = this.scenarios.map((scenario) => `  ${scenario.name}`).join('\n');
      throw new MutationError(`${found.length === 0 ? 'No scenario' : 'Several scenarios'} named "${name}". The feature has:\n${listed}`);
    }
    const scenario = found[0]!;
    if (scenario.examples.length > 0) throw new MutationError(`"${name}" is a Scenario Outline, which cannot be mutated yet.`);
    return scenario;
  }

  header(): string[] {
    return trimmed(this.lines.slice(0, this.starts[0] ?? this.lines.length));
  }

  backgroundBlock(): string[] {
    if (this.background === undefined) return [];
    return [...trimmed(this.lines.slice(this.background.start, this.background.end)), ''];
  }

  blockOf(scenario: Scenario): string[] {
    const { start, end } = this.rangeOf(scenario);
    return trimmed(this.lines.slice(start, end));
  }

  /** Tags, keyword line and description: everything of the scenario before its first step. */
  scenarioHead(scenario: Scenario): string[] {
    const { start } = this.rangeOf(scenario);
    const firstStep = scenario.steps[0]?.location.line;
    return firstStep === undefined ? this.blockOf(scenario) : trimmed(this.lines.slice(start, firstStep - 1));
  }

  stepBlocks(scenario: Scenario): StepBlock[] {
    const { end } = this.rangeOf(scenario);
    return scenario.steps.map((step: Step, index) => {
      const next = scenario.steps[index + 1]?.location.line;
      const lines = trimmed(this.lines.slice(step.location.line - 1, next === undefined ? end : next - 1));
      return { keyword: step.keyword, keywordType: step.keywordType ?? 'Unknown', text: step.text, lines };
    });
  }

  renamed(scenario: Scenario, name: string, block: readonly string[]): string[] {
    const keywordLine = scenario.location.line - 1 - this.rangeOf(scenario).start;
    return block.map((line, index) => (index === keywordLine ? `${line.slice(0, line.indexOf(scenario.keyword))}${scenario.keyword}: ${name}` : line));
  }

  replacingBlock(scenario: Scenario, block: readonly string[]): string[] {
    const { start } = this.rangeOf(scenario);
    const original = this.blockOf(scenario);
    return [...this.lines.slice(0, start), ...block, ...this.lines.slice(start + original.length)];
  }

  private rangeOf(scenario: Scenario): { start: number; end: number } {
    const index = this.childIndexOf(scenario);
    return { start: this.starts[index]!, end: this.endOf(index) };
  }

  private childIndexOf(scenario: Scenario): number {
    const scenarioStart = Math.min(scenario.location.line, ...scenario.tags.map((tag) => tag.location.line)) - 1;
    return this.starts.indexOf(scenarioStart);
  }

  private endOf(childIndex: number): number {
    return this.starts[childIndex + 1] ?? this.lines.length;
  }
}

/** Without the blank lines and comments that close a block: they belong to no step. */
function trimmed(lines: readonly string[]): string[] {
  let end = lines.length;
  while (end > 0 && (lines[end - 1]!.trim() === '' || lines[end - 1]!.trim().startsWith('#'))) end -= 1;
  return lines.slice(0, end);
}
