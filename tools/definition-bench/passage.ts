import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { ProjectCompiler } from '../../packages/cucumber/test/entry-points/lsp/wizards/definition/paths/written-project';
import { snapshotOf } from './file-snapshot';
import { generatedDefinition, type Generated } from './generation';
import { legacyGuard, type LegacyGuard } from './legacy-guard';
import { passageConfigOf } from './passage-config';
import { trialFeatureOf, type TrialScenario } from './trial-feature';
import { trialVerdicts, type CucumberFeature, type FamilyVerdict } from './trial-verdicts';

/** A case of the catalogue: the scenario of the trial, and the answers given to the assistant. */
export interface BenchCase extends TrialScenario {
  readonly answers: readonly (readonly [string, string])[];
  /** For a When that performs a new use case, the answers given to the assistant that declares it. */
  readonly useCaseAnswers?: readonly (readonly [string, string])[];
}

export interface CaseResult {
  readonly id: string;
  readonly generation: Exclude<Generated, { kind: 'written' }> | { readonly kind: 'written'; readonly files: Record<string, string> };
  readonly compileErrors?: readonly string[];
  readonly trial?: FamilyVerdict | { readonly verdict: 'notPlayed'; readonly log: string };
  /** The legacy suite, played beside the trial: a migration that breaks it is a defect whatever the trial says. */
  readonly legacy?: LegacyGuard;
}

const PASSAGE = 'passage';
const LEGACY_FEATURES = 'test/integration/features/legacy';

/** Where the definitions of a case come from: the assistant, or the files of a completion written beside the bench. */
export type DefinitionSource = { readonly kind: 'assistant' } | { readonly kind: 'completed'; readonly directory: string };

/** Each case of the catalogue, one after the other, alone in the project: its definitions written, compiled, played, judged. */
export function playedPassage(benchDirectory: string, cases: readonly BenchCase[], source: DefinitionSource = { kind: 'assistant' }): CaseResult[] {
  const compiler = new ProjectCompiler(path.join(benchDirectory, 'tsconfig.json'));
  return cases.map((benchCase) => {
    clearedPassage(benchDirectory);
    try {
      const generation = source.kind === 'assistant' ? generatedFor(benchDirectory, benchCase) : completedFor(benchDirectory, benchCase, source.directory);
      return generation.kind === 'written' ? playedCase(benchDirectory, compiler, benchCase, generation.files) : { id: benchCase.id, generation };
    } finally {
      clearedPassage(benchDirectory);
    }
  });
}

function generatedFor(benchDirectory: string, benchCase: BenchCase): Generated {
  const before = [benchCase.actor, ...(benchCase.given ?? []), ...(benchCase.probe === undefined && benchCase.act !== undefined ? [benchCase.act] : [])];
  const start = { before, step: benchCase.step };
  const answered = (answers: BenchCase['answers']) => answers.map(([question, answer]): [string, string] => [question, answer]);
  return generatedDefinition(benchDirectory, start, answered(benchCase.answers), answered(benchCase.useCaseAnswers ?? []));
}

/** The completed files of a case, kept under the path they are written to in the bench (`<directory>/<id>/test/…`). */
function completedFor(benchDirectory: string, benchCase: BenchCase, directory: string): Generated {
  const root = path.join(directory, benchCase.id);
  if (!fs.existsSync(root)) return { kind: 'unanswered', question: 'completion' };
  const files = new Map<string, string>();
  for (const relative of fs.readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    const file = path.join(root, relative);
    if (fs.statSync(file).isFile()) files.set(path.join(benchDirectory, relative), fs.readFileSync(file, 'utf8'));
  }
  return { kind: 'written', files };
}

function playedCase(benchDirectory: string, compiler: ProjectCompiler, benchCase: BenchCase, written: ReadonlyMap<string, string>): CaseResult {
  const snapshot = snapshotOf(written.keys());
  try {
    for (const [file, text] of written) writeFile(file, text);
    const featureFile = path.join(benchDirectory, 'test/integration/features', PASSAGE, `${benchCase.id}.feature`);
    writeFile(featureFile, trialFeatureOf(benchCase));
    const files = Object.fromEntries([...written].map(([file, text]) => [path.relative(benchDirectory, file), text]));
    return { id: benchCase.id, generation: { kind: 'written', files }, compileErrors: compiler.errorsWith(written), ...playedTrial(benchDirectory, benchCase.id, featureFile) };
  } finally {
    snapshot.restore();
  }
}

/** The two scenarios of the case and the legacy suite played by Cucumber, judged from its JSON report; a run that stops before them is told with its log. */
function playedTrial(benchDirectory: string, id: string, featureFile: string): Pick<CaseResult, 'trial' | 'legacy'> {
  const report = path.join(benchDirectory, 'reports', PASSAGE, `${id}.json`);
  fs.rmSync(report, { force: true });
  const legacy = fs.existsSync(path.join(benchDirectory, LEGACY_FEATURES)) ? [LEGACY_FEATURES] : [];
  const config = path.join(benchDirectory, 'reports', PASSAGE, 'cucumber.passage.mjs');
  writeFile(config, passageConfigOf('../../cucumber.mjs', [path.relative(benchDirectory, featureFile), ...legacy]));
  const run = spawnSync('npx', ['cucumber-js', '--config', path.relative(benchDirectory, config), '--exit', '--format', `json:${report}`], {
    cwd: benchDirectory,
    encoding: 'utf8',
    env: { ...process.env, NODE_OPTIONS: '--import tsx', SEMANTIC_CUCUMBER_LOCALE: 'en', SEMANTIC_CUCUMBER_NO_REGISTRY: '1' },
  });
  const played = fs.existsSync(report) && fs.statSync(report).size > 0 ? (JSON.parse(fs.readFileSync(report, 'utf8')) as CucumberFeature[]) : undefined;
  const verdict = played === undefined ? undefined : trialVerdicts(played).find((found) => found.family === id);
  return {
    trial: verdict ?? { verdict: 'notPlayed', log: `${run.stdout}\n${run.stderr}`.trim().split('\n').slice(-30).join('\n') },
    ...(played === undefined ? {} : { legacy: legacyGuard(played) }),
  };
}

function clearedPassage(benchDirectory: string): void {
  for (const folder of ['test/integration/steps', 'test/integration/features']) fs.rmSync(path.join(benchDirectory, folder, PASSAGE), { recursive: true, force: true });
}

function writeFile(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
