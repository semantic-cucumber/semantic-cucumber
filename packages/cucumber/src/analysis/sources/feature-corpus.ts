import path from 'node:path';
import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator, StepKeywordType, type Scenario } from '@cucumber/messages';
import type { NarrativeRole } from '../../vocabulary/steps/narrative-role';
import { playedScenarioName, scenarioKey, withExampleValues } from '../../vocabulary/scenario-identity';
import { useCaseTagOf, type UseCaseTagReading } from '../../vocabulary/use-case-tag';
import { diskSources, type ProjectSources } from './project-sources';
import { posixPath } from '../../support/posix-path';

export interface StepOccurrence {
  readonly text: string;
  readonly role: NarrativeRole | undefined;
  /** As written: `And`, `But` or `*` included. */
  readonly keyword?: string;
  readonly feature: string;
  readonly scenario: string;
  readonly line: number;
  /** The line of the scenario heading: where its block of lines starts. */
  readonly scenarioLine: number;
  /** The scenario as the run knows it: file, case line and the name Cucumber gives it. */
  readonly key: string;
  /** The use case its scenario tests, by its `@use-case` tag; absent reads as none. */
  readonly useCaseTag?: UseCaseTagReading;
}

// A conjunction and `*` have no role of their own.
const ROLE_OF_KEYWORD_TYPE: Partial<Record<StepKeywordType, NarrativeRole>> = {
  [StepKeywordType.CONTEXT]: 'context',
  [StepKeywordType.ACTION]: 'action',
  [StepKeywordType.OUTCOME]: 'outcome',
};

/** The official parser rather than a line reader: doc strings, tables, comments and tags are traps it already handles. */
export function readFeature(file: string, root: string, sources: ProjectSources = diskSources): StepOccurrence[] {
  const parser = new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher());
  const document = parser.parse(sources.read(file));
  const relative = posixPath(path.relative(root, file) || path.basename(file));
  const found: StepOccurrence[] = [];

  // Background steps belong to every scenario of the file. Isolating them in a pseudo-scenario detached the state they
  // set from the scenario using it, and the branches view lost exactly what it looks for.
  const background: Step[] = [];

  const emit = (scenario: Scenario, inherited: readonly Step[]): void => {
    const steps = [...inherited, ...roled(scenario.steps)];

    // An outline is a template: read as is, it put « GET <endpoint> » in the model instead of the Examples' routes.
    for (const { cells, values, line, rowId } of casesOf(scenario)) {
      const key = scenarioKey(relative, line ?? scenario.location.line, withExampleValues(scenario.name, values));
      const useCaseTag = useCaseTagOf(document, rowId === undefined ? [scenario.id] : [scenario.id, rowId]);
      for (const step of steps) {
        found.push({
          text: withExampleValues(step.text, values),
          role: step.role,
          keyword: step.keyword,
          feature: relative,
          scenario: playedScenarioName(scenario.name, cells === undefined ? undefined : { cells, values }),
          line: step.line,
          scenarioLine: scenario.location.line,
          key,
          useCaseTag,
        });
      }
    }
  };

  for (const child of document.feature?.children ?? []) {
    if (child.background !== undefined) {
      background.push(...roled(child.background.steps));
      continue;
    }

    if (child.scenario !== undefined) {
      emit(child.scenario, background);
      continue;
    }

    // A `Rule:`'s scenarios run, so analysis must descend into it; its own Background adds to the feature's.
    if (child.rule !== undefined) {
      const ruleBackground: Step[] = [];
      for (const ruleChild of child.rule.children ?? []) {
        if (ruleChild.background !== undefined) {
          ruleBackground.push(...roled(ruleChild.background.steps));
          continue;
        }
        if (ruleChild.scenario !== undefined) {
          emit(ruleChild.scenario, [...background, ...ruleBackground]);
        }
      }
    }
  }

  return found;
}

interface Step {
  readonly text: string;
  readonly role: NarrativeRole | undefined;
  readonly keyword: string;
  readonly line: number;
}

interface Case {
  /** `undefined` for an ordinary scenario, without Examples. */
  readonly cells: readonly string[] | undefined;
  readonly values: ReadonlyMap<string, string>;
  /** The line of the `Examples` row, `undefined` for an ordinary scenario. */
  readonly line: number | undefined;
  readonly rowId: string | undefined;
}

/** A conjunction and `*` inherit the preceding keyword: the role the reader understands is the one to check. */
function roled(steps: readonly { keyword: string; keywordType?: StepKeywordType; text: string; location: { line: number } }[]): Step[] {
  let inherited: NarrativeRole | undefined;

  return steps.map((step) => {
    const own = step.keywordType === undefined ? undefined : ROLE_OF_KEYWORD_TYPE[step.keywordType];
    if (own !== undefined) inherited = own;

    return { text: step.text, role: own ?? inherited, keyword: step.keyword.trim(), line: step.location.line };
  });
}

/** One, or one per Examples row. */
function casesOf(scenario: {
  examples?: readonly {
    tableHeader?: { cells: readonly { value: string }[] };
    tableBody?: readonly { id: string; cells: readonly { value: string }[]; location: { line: number } }[];
  }[];
}): Case[] {
  const cases: Case[] = [];

  for (const examples of scenario.examples ?? []) {
    const columns = (examples.tableHeader?.cells ?? []).map((cell) => cell.value);

    for (const row of examples.tableBody ?? []) {
      const cellValues = row.cells.map((cell) => cell.value);
      cases.push({
        cells: cellValues,
        values: new Map(columns.map((column, index) => [column, cellValues[index] ?? ''])),
        line: row.location.line,
        rowId: row.id,
      });
    }
  }

  return cases.length > 0 ? cases : [{ cells: undefined, values: new Map(), line: undefined, rowId: undefined }];
}

/** In a stable order. */
export function findFeatureFiles(root: string, sources: ProjectSources = diskSources): string[] {
  return sources.list(root, (name) => name.endsWith('.feature'));
}

/** In a stable order. */
export function findStepFiles(root: string, sources: ProjectSources = diskSources): string[] {
  const extensions = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
  return sources.list(root, (name) => extensions.has(path.extname(name)));
}
