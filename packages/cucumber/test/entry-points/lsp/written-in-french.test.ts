import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CodeLens, Diagnostic } from 'vscode-languageserver-protocol';
import type { ScenarioItem } from '../../../src/entry-points/lsp/protocol';
import { REPOSITORY_ROOT } from '../../package-paths';
import { openSession, uriOf, type LspSession } from './lsp-session';

const BENCH = path.join(REPOSITORY_ROOT, 'examples/technical-bench');
const FRENCH = path.join(BENCH, 'test/integration/features/http/written-in-french.feature');
// Not on disk: the same feature, line for line, its keywords in English.
const ENGLISH = path.join(BENCH, 'test/integration/features/http/written-in-english.feature');

const IN_ENGLISH: readonly (readonly [RegExp, string])[] = [
  [/^# language: fr$/m, '# language: en'],
  [/^Fonctionnalité:/m, 'Feature:'],
  [/^(\s*)Contexte:/gm, '$1Background:'],
  [/^(\s*)Plan du scénario:/gm, '$1Scenario Outline:'],
  [/^(\s*)Scénario:/gm, '$1Scenario:'],
  [/^(\s*)Exemples:/gm, '$1Examples:'],
  [/^(\s*)Soit /gm, '$1Given '],
  [/^(\s*)Quand /gm, '$1When '],
  [/^(\s*)Alors /gm, '$1Then '],
  [/^(\s*)Et /gm, '$1And '],
];

// A step just typed that no definition says: a diagnostic each version must show alike.
const typed = (feature: string) => feature.replace(/^(\s*Et the service received from Ada the query parameter "page" set to "2")$/m, '$1\n    Et Ada does what no step says');
const french = typed(fs.readFileSync(FRENCH, 'utf8'));
const english = IN_ENGLISH.reduce((text, [french, english]) => text.replace(french, english), french);

let session: LspSession;

beforeAll(async () => {
  session = await openSession(BENCH);
  session.open(uriOf(FRENCH), french);
  session.open(uriOf(ENGLISH), english);
});

afterAll(async () => {
  await session.shutdown();
});

// The Box opens a scenario's last run: only the French feature, played by the bench, has one.
const opensItsRun = (lens: CodeLens) => (lens.command?.arguments?.[0] as { kind?: string } | undefined)?.kind === 'box';
const lensesOf = async (file: string) =>
  (await session.request<CodeLens[]>('textDocument/codeLens', { textDocument: { uri: uriOf(file) } }))
    .filter((lens) => !opensItsRun(lens))
    .map((lens) => `${lens.range.start.line} ${lens.command?.title ?? ''}`)
    .sort();
const diagnosticsOf = async (file: string) =>
  (await session.diagnostics(uriOf(file), (all: readonly Diagnostic[]) => all.length > 0)).map((diagnostic) => `${diagnostic.range.start.line} ${diagnostic.code} ${diagnostic.message}`);
const treeOf = async (file: string) => {
  const [tree] = await session.request<ScenarioItem[]>('semanticCucumber/scenarios', { uri: uriOf(file) });
  const shape = (item: ScenarioItem): unknown => ({ label: item.label, line: item.range.start.line, children: item.children.map(shape) });
  return tree === undefined ? undefined : shape(tree);
};

describe('a feature written in French, in the editor', () => {
  it('shows the lenses of its English version, on the same lines', async () => {
    const lenses = await lensesOf(ENGLISH);

    expect(lenses.length).toBeGreaterThan(0);
    expect(await lensesOf(FRENCH)).toEqual(lenses);
  });

  it('says the diagnostics of its English version: the step no definition says', async () => {
    const diagnostics = await diagnosticsOf(ENGLISH);

    expect(diagnostics.some((diagnostic) => diagnostic.includes('undefined'))).toBe(true);
    expect(await diagnosticsOf(FRENCH)).toEqual(diagnostics);
  });

  it('lists its scenarios in the Testing view as its English version, an outline with one child per example', async () => {
    const tree = await treeOf(ENGLISH);

    expect(tree).toMatchObject({ children: [{ line: 9 }, { line: 16, children: [{ line: 22 }, { line: 23 }] }] });
    expect(await treeOf(FRENCH)).toEqual({ ...(tree as object), label: 'Une feature écrite en français se joue et se lit comme une feature anglaise' });
  });
});
