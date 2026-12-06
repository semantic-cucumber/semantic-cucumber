import { readGherkinLines, type GherkinHeading, type GherkinStep } from '../../../analysis/sources/gherkin-lines';
import type { NarrativeRole } from '../../../vocabulary/steps/narrative-role';
import { playedScenarioName } from '../../../vocabulary/scenario-identity';

/** A step as an editor shows it, read line by line so that a feature half written still reads. */
export interface FeatureStep {
  /** 0-based. */
  readonly line: number;
  /** As written, in the feature's language: `Given`, `Soit`. */
  readonly keyword: string;
  readonly kind: GherkinStep;
  /** The role its keyword gives, `And` and `But` taking the one before; undefined before any Given, When or Then. */
  readonly role: NarrativeRole | undefined;
  readonly text: string;
  readonly textStart: number;
  readonly textEnd: number;
  /** The 0-based line of the heading of the block it belongs to: a scenario, a background, a rule. */
  readonly blockLine: number;
  readonly inBackground: boolean;
}

export interface FeatureBlock {
  readonly line: number;
  readonly kind: 'background' | 'scenario';
}

const ROLE_OF: Partial<Record<GherkinStep, NarrativeRole>> = { given: 'context', when: 'action', then: 'outcome' };

export function readFeatureSteps(text: string): FeatureStep[] {
  const steps: FeatureStep[] = [];
  let blockLine = 0;
  let inBackground = false;
  let role: NarrativeRole | undefined;
  readGherkinLines(text).forEach((read, line) => {
    if (read.kind === 'heading') {
      if (read.heading === 'examples') return;
      blockLine = line;
      inBackground = read.heading === 'background';
      role = undefined;
      return;
    }
    if (read.kind !== 'step') return;
    role = ROLE_OF[read.step] ?? role;
    steps.push({ line, keyword: read.keyword, kind: read.step, role, text: read.text, textStart: read.textStart, textEnd: read.textEnd, blockLine, inBackground });
  });
  return steps;
}

export function readFeatureBlocks(text: string): FeatureBlock[] {
  return readGherkinLines(text).flatMap((read, line) => {
    if (read.kind !== 'heading' || !OPENS_A_BLOCK.has(read.heading)) return [];
    return [{ line, kind: read.heading === 'background' ? ('background' as const) : ('scenario' as const) }];
  });
}

/** A line a run keys a scenario by — a scenario's heading, or each example row of an outline —, with the name it runs under. */
export interface ScenarioRunLine {
  /** 0-based. */
  readonly line: number;
  /** The 0-based line of the scenario's heading. */
  readonly blockLine: number;
  readonly name: string;
  /** The 0-based lines of every scenario of its name in the feature, its own included. */
  readonly homonyms: readonly number[];
}

const TABLE_ROW = /^\s*\|/;
const OPENS_A_BLOCK: ReadonlySet<GherkinHeading> = new Set(['background', 'scenario', 'outline']);

export function readScenarioRunLines(text: string): ScenarioRunLine[] {
  const played = readGherkinLines(text).flatMap((heading, line) => {
    if (heading.kind !== 'heading' || (heading.heading !== 'scenario' && heading.heading !== 'outline')) return [];
    const rows = exampleRowsOf(text, line);
    if (rows.length === 0) return [{ line, blockLine: line, name: heading.title }];
    return rows.map((row) => ({ line: row.line, blockLine: line, name: playedScenarioName(heading.title, row) }));
  });
  return played.map((run) => ({ ...run, homonyms: played.filter((other) => other.name === run.name).map((other) => other.line) }));
}

/** A row an outline is played with: its cells, each a value by column. */
export interface ExampleRow {
  /** 0-based. */
  readonly line: number;
  readonly cells: readonly string[];
  readonly values: ReadonlyMap<string, string>;
}

/** The rows the outline whose heading is at this line is played with; none for a scenario. */
export function exampleRowsOf(text: string, blockLine: number): ExampleRow[] {
  const read = readGherkinLines(text);
  const lines = text.split('\n');
  const rows: ExampleRow[] = [];
  let columns: readonly string[] | undefined;
  let inExamples = false;
  for (let line = blockLine + 1; line < lines.length; line += 1) {
    const heading = read[line];
    if (heading?.kind === 'heading' && heading.heading !== 'examples') break;
    if (heading?.kind === 'heading') {
      inExamples = true;
      columns = undefined;
    } else if (inExamples && TABLE_ROW.test(lines[line]!)) {
      const cells = cellsOf(lines[line]!);
      if (columns === undefined) columns = cells;
      else rows.push({ line, cells, values: new Map(columns.map((column, index) => [column, cells[index] ?? ''])) });
    }
  }
  return rows;
}


const ESCAPED_IN_A_CELL: Readonly<Record<string, string | undefined>> = { n: '\n', '|': '|', '\\': '\\' };

// Read as Gherkin does, a character at a time: `\\|` is a backslash that ends its cell, not an escaped bar, and a
// backslash before anything but a bar, a backslash or an `n` is itself.
function cellsOf(row: string): string[] {
  const cells: string[] = [];
  let cell = '';
  const written = row.trim().replace(/^\|/, '');
  for (let index = 0; index < written.length; index += 1) {
    const character = written[index]!;
    const escaped = character === '\\' ? ESCAPED_IN_A_CELL[written[index + 1] ?? ''] : undefined;
    if (escaped !== undefined) {
      index += 1;
      cell += escaped;
    } else if (character === '|') {
      cells.push(cell.trim());
      cell = '';
    } else cell += character;
  }
  return cell.trim() === '' ? cells : [...cells, cell.trim()];
}
