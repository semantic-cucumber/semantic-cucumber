import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { reportModelOf } from '../../packages/cucumber/src/model/facts/run/frozen-model';
import { modelFacts } from '../report-reference/model-facts';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { keyedRuns, photoDifferences, stableForm } from './photo-diff';
import { boxOutputsOf, runChecks, verdictsOf } from './run-projection';

const LIBRARY_CLI = path.resolve(import.meta.dirname, '../../packages/cucumber/bin/semantic-cucumber.js');
const NO_RUN = '/nonexistent/no-run.json';

/** Keys a run fills anew each time; a run is otherwise photographed by what its checks found (`run-projection`). */
const VOLATILE = ['libraryVersion', 'durationMs', 'startedAt', 'finishedAt', 'endedAt', 'generatedAt', 'git', 'traceId'];

const USAGE = [
  'npx tsx tools/verb-photo/cli.ts take --name <corpus> --cwd <corpus folder> --kind analysis|run [--run <run file>] --out <photo folder>',
  'npx tsx tools/verb-photo/cli.ts compare --before <photo folder> --after <photo folder> [--expected <module exporting expected(before)>] [--noise <file of "<photo file> <path>" lines, # for a reason>]',
].join('\n');

async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  const option = (name: string): string | undefined => {
    const at = rest.indexOf(`--${name}`);
    return at === -1 ? undefined : rest[at + 1];
  };
  if (command === 'take') return take(option('name'), option('cwd'), option('kind'), option('out'), option('run'));
  if (command === 'compare') return compare(option('before'), option('after'), option('expected'), option('noise'));
  console.error(USAGE);
  return 1;
}

/** The facts the library writes of a corpus, without its run or with its last one, and the model a report judges of them. */
function take(name: string | undefined, cwd: string | undefined, kind: string | undefined, out: string | undefined, run?: string): number {
  if (name === undefined || cwd === undefined || out === undefined || (kind !== 'analysis' && kind !== 'run')) {
    console.error(USAGE);
    return 1;
  }
  fs.mkdirSync(out, { recursive: true });
  const factsFile = path.resolve(out, `${name}.${kind}.facts.json`);
  execFileSync('node', [LIBRARY_CLI, 'model', ...(kind === 'analysis' ? ['--from-run', NO_RUN] : run === undefined ? [] : ['--from-run', run]), '--out', factsFile], { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
  const facts = JSON.parse(fs.readFileSync(factsFile, 'utf8')) as { run?: { runs: Parameters<typeof runChecks>[0][] } };
  const judged = reportModelOf(facts) as ReportModel;
  const write = (suffix: string, value: unknown): void => fs.writeFileSync(path.resolve(out, `${name}.${kind}.${suffix}`), JSON.stringify(stableForm(value, []), null, 1));
  if (facts.run === undefined) {
    write('facts.json', facts);
    write('judged.json', judged);
    return done(name, kind, out);
  }
  fs.rmSync(factsFile);
  const runs = keyedRuns(facts.run.runs);
  write('facts.raw.json', { ...facts, run: { ...facts.run, runs } });
  write('judged.raw.json', judged);
  write('checks.json', Object.fromEntries(Object.entries(runs).map(([key, recorded]) => [key, runChecks(recorded as Parameters<typeof runChecks>[0])])));
  write('verdicts.json', verdictsOf(modelFacts(judged), judged.incompleteness));
  write('box.json', boxOutputsOf(judged as unknown as Parameters<typeof boxOutputsOf>[0]));
  return done(name, kind, out);
}

function done(name: string, kind: string, out: string): number {
  console.log(`${name} ${kind}: ${out}`);
  return 0;
}

/** Each photo of the folder before against the one of the same name after, the expected change applied to the first. */
async function compare(before: string | undefined, after: string | undefined, expectedModule: string | undefined, noiseFile: string | undefined): Promise<number> {
  if (before === undefined || after === undefined) {
    console.error(USAGE);
    return 1;
  }
  const expected = expectedModule === undefined ? undefined : ((await import(pathToFileURL(path.resolve(expectedModule)).href)) as { expected: (photo: unknown) => unknown }).expected;
  const noise = noiseFile === undefined ? [] : noiseOf(fs.readFileSync(noiseFile, 'utf8'));
  let differing = 0;
  for (const file of fs.readdirSync(before).filter((entry) => entry.endsWith('.json') && !entry.endsWith('.raw.json')).sort()) {
    const afterFile = path.resolve(after, file);
    if (!fs.existsSync(afterFile)) {
      console.log(`${file}: no photo after`);
      differing += 1;
      continue;
    }
    const read = (folder: string): unknown => JSON.parse(fs.readFileSync(path.resolve(folder, file), 'utf8'));
    const differences = photoDifferences(read(before), read(after), { volatile: VOLATILE, expected, limit: 40, unordered: true, noise: noise.filter((entry) => entry.file === file).map((entry) => entry.path) });
    console.log(differences.length === 0 ? `${file}: identical` : [`${file}:`, ...differences.map((line) => `  ${line}`)].join('\n'));
    if (differences.length > 0) differing += 1;
  }
  return differing === 0 ? 0 : 1;
}

function noiseOf(text: string): { readonly file: string; readonly path: string }[] {
  return text
    .split('\n')
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter((line) => line !== '')
    .map((line) => {
      const [file = '', ...rest] = line.split(/\s+/);
      return { file, path: rest.join(' ') };
    });
}

process.exitCode = await main(process.argv.slice(2));
