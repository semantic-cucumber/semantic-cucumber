import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { diskSources } from '../../../../../src/analysis/sources/project-sources';
import { analysedProject } from '../../../../../src/entry-points/lsp/workspace/analysed-project';
import type { EditorProject } from '../../../../../src/entry-points/lsp/workspace/editor-project';
import { loadRunConfig } from '../../../../../src/configuration/project/run-config';
import { resolveIntegrationBase } from '../../../../../src/configuration/project/integration-base';
import { givenIntentStep } from '../../../../../src/entry-points/lsp/wizards/definition/given/given-intents';

const translate = createTranslator(CATALOGS.en, 'en');
const DEMO_SHOP = path.resolve(__dirname, '../../../../../../../apps/demo-shop');
const PROJECTS = ['orders', 'inventory', 'notifications', 'customers', 'catalog', 'shipping', 'storefront', 'get-started'];
const DATABASE_KINDS = new Set(['SqlDatabase', 'DocumentDatabase', 'Cache']);
const BY_OPERATION: Readonly<Record<string, string>> = {
  ActorIs: 'declareActor',
  ActorHasRoles: 'actorRole',
  ActorHasAccessToScope: 'scope',
  ResourceInScope: 'resource',
  ActorProperty: 'actorProperty',
  ActorSignedIn: 'signedIn',
  ActorSignedOut: 'signedOut',
  ActorHasInvalidCredentials: 'invalidCredentials',
};

interface Declared {
  readonly operation?: string;
  readonly file: string;
  readonly line: number;
  readonly facets?: readonly string[];
  readonly observes?: string;
}

/**
 * The intents whose path writes the definition the author wrote by hand: its operation, else for a State the kind of the
 * system it sets up and, on an API, the answer its body gives. Entity writes any State by asking its target, and a
 * failure with a 5xx or a 404 is also what « down » and « unknown » write. None, when the definition does not say.
 */
function rightIntents(declared: Declared, project: EditorProject): readonly string[] {
  if (declared.operation !== undefined && BY_OPERATION[declared.operation] !== undefined) return [BY_OPERATION[declared.operation]!];
  if (declared.operation !== 'State') return [];
  const facets = declared.facets ?? (declared.observes === undefined ? [] : [declared.observes]);
  if (facets.length > 1) return ['entity', ...facets.flatMap((facet) => rightIntents({ ...declared, facets: [facet] }, project))];
  const kind = project.systems.find((system) => system.variable === facets[0]?.split('.')[0])?.kind;
  if (kind === undefined) return [];
  if (DATABASE_KINDS.has(kind)) return ['data', 'entity'];
  if (kind !== 'ExternalApi') return ['otherState', 'entity'];
  return apiIntents(callOf(path.resolve(project.root, declared.file), declared.line));
}

function apiIntents(body: string): readonly string[] {
  const statuses = [...body.matchAll(/\.failsWith\(\s*(?:\{[^}]*\}\s*,\s*)?(\d{3})/g)].map((match) => Number(match[1]));
  const answers = [/\.unavailable\(/.test(body) && 'apiDown', /\.failsWith\(/.test(body) && 'apiError', /\.unknownResource\(/.test(body) && 'unknown', /\.(succeedsWith|succeedsWithFile|merges)\(/.test(body) && 'mock'].filter((answer): answer is string => answer !== false);
  if (answers.length !== 1) return [];
  return [answers[0]!, 'entity', ...(statuses.some((status) => status >= 500) ? ['apiDown'] : []), ...(statuses.includes(404) ? ['unknown'] : [])];
}

/** The call a definition opens at its line, up to its last chained `.applyIn(…)`, its legacy body left out. */
function callOf(file: string, line: number): string {
  const text = fs.readFileSync(file, 'utf8').split('\n').slice(Math.max(0, line - 1)).join('\n');
  const end = text.search(/\n(Given|When|Then)\s*\./);
  return (end < 0 ? text : text.slice(0, end)).replace(/\.forLegacyScenarios\([\s\S]*$/, '');
}

interface Measured {
  readonly text: string;
  readonly right: readonly string[];
  readonly preselected?: string;
}

function measured(name: string): Measured[] {
  const root = path.join(DEMO_SHOP, name);
  const project = analysedProject(resolveIntegrationBase(path.resolve(root, loadRunConfig(root).root ?? '.')), root, diskSources);
  return project.featureFiles().flatMap((file) =>
    project.stepsOf(file).flatMap((step) => {
      const declarations = [...new Set(step.played.map((played) => played.matches[0]?.declaration))];
      if (step.role !== 'context' || step.status !== 'semantic' || declarations.length !== 1 || declarations[0] === undefined) return [];
      const right = rightIntents(declarations[0] as Declared, project);
      if (right.length === 0) return [];
      const asked = givenIntentStep(project, step.text, translate);
      const first = asked.kind === 'choice' && asked.startsUnchosen !== true && asked.sections.length > 1 ? asked.sections[0]?.options[0]?.id : undefined;
      return [{ text: step.text, right, ...(first === undefined ? {} : { preselected: first }) }];
    }),
  );
}

describe('what the Givens of demo-shop suggest, against the definitions their authors wrote', () => {
  const steps = PROJECTS.flatMap(measured);
  const wrong = steps.filter(({ preselected, right }) => preselected !== undefined && !right.includes(preselected));
  const rightOnes = steps.filter(({ preselected, right }) => preselected !== undefined && right.includes(preselected));

  it('measures every Given its authors wrote a semantic definition for', { timeout: 120_000 }, () => {
    expect(steps.length).toBeGreaterThan(250);
  });

  it('starts on a wrong answer for one Given in a hundred at most: an author follows what the assistant chose for them', () => {
    expect(wrong.map(({ text, preselected }) => `${text} → ${preselected}`).length).toBeLessThanOrEqual(Math.floor(steps.length / 100));
  });

  it('starts on the right answer for four Givens in five at least, the rest left to choose among the suggestions', () => {
    expect(rightOnes.length / steps.length).toBeGreaterThanOrEqual(0.8);
  });
});
