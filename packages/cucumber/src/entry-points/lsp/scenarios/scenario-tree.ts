import path from 'node:path';
import { readGherkinLines, type GherkinLine } from '../../../analysis/sources/gherkin-lines';
import type { MessageKey, Translate } from '../../../i18n';
import { lineRange, uriOf } from '../workspace/locations';
import type { ScenarioItem } from '../protocol';

const TABLE_ROW = /^\s*\|(.*)\|\s*$/;

interface ReadScenario {
  readonly line: number;
  readonly name: string;
  readonly rows: { readonly line: number; readonly values: Readonly<Record<string, string>> }[];
}

/**
 * A feature as the Testing view lists it: its scenarios, an outline with one child per example row, each with the
 * target `run` takes. A row is named by the outline with its values substituted, its line added where two read alike.
 */
export function scenarioTree(file: string, text: string, displayRoot: string, translate: Translate<MessageKey>): ScenarioItem {
  const lines = text.split('\n');
  const read = readGherkinLines(text);
  const featureIndex = read.findIndex((line) => line.kind === 'heading' && line.heading === 'feature');
  const featureLine = Math.max(0, featureIndex);
  const feature = read[featureIndex];
  const relative = path.relative(displayRoot, file);
  const item = (label: string, line: number, target: string, children: readonly ScenarioItem[] = []): ScenarioItem => ({ label, uri: uriOf(file), range: lineRange(line), target, children });
  const children = readScenarios(lines, read).map((scenario) => {
    if (scenario.rows.length === 0) return item(scenario.name, scenario.line, `${relative}:${scenario.line + 1}`);
    const names = scenario.rows.map((row) => scenario.name.replace(/<([^<>]+)>/g, (whole, column: string) => row.values[column] ?? whole));
    const rows = scenario.rows.map((row, index) => {
      const name = names[index] ?? scenario.name;
      const label = names.filter((other) => other === name).length > 1 ? translate('editor.tree.rowAtLine', { name, line: row.line + 1 }) : name;
      return item(label, row.line, `${relative}:${row.line + 1}`);
    });
    return item(scenario.name, scenario.line, `${relative}:${scenario.line + 1}`, rows);
  });
  return item(feature?.kind === 'heading' ? feature.title : path.basename(file), featureLine, relative, children);
}

function readScenarios(lines: readonly string[], read: readonly GherkinLine[]): ReadScenario[] {
  const scenarios: ReadScenario[] = [];
  let header: string[] | undefined;
  let inExamples = false;
  lines.forEach((written, line) => {
    const heading = read[line];
    if (heading?.kind === 'heading' && (heading.heading === 'scenario' || heading.heading === 'outline')) {
      scenarios.push({ line, name: heading.title, rows: [] });
      inExamples = false;
      return;
    }
    if (heading?.kind === 'heading' && heading.heading === 'examples') {
      inExamples = true;
      header = undefined;
      return;
    }
    const row = TABLE_ROW.exec(written);
    const scenario = scenarios.at(-1);
    if (!inExamples || row === null || scenario === undefined) return;
    const cells = (row[1] ?? '').split('|').map((cell) => cell.trim());
    if (header === undefined) header = cells;
    else scenario.rows.push({ line, values: Object.fromEntries(header.map((column, index) => [column, cells[index] ?? ''])) });
  });
  return scenarios;
}
