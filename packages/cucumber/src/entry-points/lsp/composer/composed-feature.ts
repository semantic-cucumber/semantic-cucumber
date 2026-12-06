import { readGherkinLines, type GherkinLine } from '../../../analysis/sources/gherkin-lines';
import type { ComposedScenario } from '../protocol';

/** The feature a scenario is composed for, as it reads with the scenario written in it. */
export interface ComposedFeature {
  readonly uri: string;
  readonly scenario: ComposedScenario;
  /** The feature as the editor holds it. */
  readonly written: string;
  readonly text: string;
  /** The 0-based line of the scenario's heading in `text`: a line of the composed text is this far down the feature. */
  readonly start: number;
  /** Whether it takes the place of a scenario of the feature, rather than adding one. */
  readonly replaces: boolean;
}

const OPENS_THE_NEXT_BLOCK = /^\s*(@|#|$)/;

/** The scenario composed in place of the one at its line, or added at the end of the feature after a blank line. */
export function composedFeature(written: string, scenario: ComposedScenario): ComposedFeature {
  const lines = written.split('\n');
  const block = scenario.line === undefined ? undefined : scenarioBlockAt(lines, readGherkinLines(written), scenario.line);
  if (block === undefined) {
    const kept = written.replace(/\n*$/, '');
    return { uri: scenario.uri, scenario, written, text: `${kept}\n\n${scenario.text}\n`, start: kept.split('\n').length + 1, replaces: false };
  }
  const text = [...lines.slice(0, block.start), scenario.text, ...lines.slice(block.end + 1)].join('\n');
  return { uri: scenario.uri, scenario, written, text, start: block.start, replaces: true };
}

/** The lines of the scenario holding a line, both ends included: the tags and blank lines above the next block are not its own. */
function scenarioBlockAt(lines: readonly string[], read: readonly GherkinLine[], line: number): { start: number; end: number } | undefined {
  const opensABlock = (at: number) => {
    const heading = read[at];
    return heading?.kind === 'heading' && heading.heading !== 'examples';
  };
  const isScenario = (at: number) => {
    const heading = read[at];
    return heading?.kind === 'heading' && (heading.heading === 'scenario' || heading.heading === 'outline');
  };
  let start = line;
  while (start >= 0 && !opensABlock(start)) start -= 1;
  if (start < 0 || !isScenario(start)) return undefined;
  let next = start + 1;
  while (next < lines.length && !opensABlock(next)) next += 1;
  let end = next - 1;
  while (end > start && OPENS_THE_NEXT_BLOCK.test(lines[end] ?? '')) end -= 1;
  return { start, end };
}
