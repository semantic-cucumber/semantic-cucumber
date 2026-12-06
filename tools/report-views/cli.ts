import path from 'node:path';
import fs from 'node:fs';
import { benchScreens, frozenScreensOf } from './bench';
import { departuresFrom, writeReference, type Screens } from './references';
import { replayTolerant } from './replay-tolerance';

/**
 * `npx vite-node --config vitest.config.ts tools/report-views/cli.ts write|check --model <frozen model> --reference <folder>`:
 * what each screen of the report receives from a model, one file a screen. `write` keeps it as the reference, `check`
 * says by its path each value that departs from it. `write-bench` and `check-bench` do it for the models of the bench,
 * whose references `test:unit` checks. `--application` names the application the project declares, which the end of its run
 * reads. `--replay` compares a replayed run: see `replay-tolerance.ts`. Through vite-node: the report imports its HTML
 * template as text.
 */
const SHOWN = Number(process.env.REPORT_VIEWS_SHOWN ?? 40);

function optionValue(argv: readonly string[], option: string): string | undefined {
  const at = argv.indexOf(option);
  return at === -1 ? undefined : argv[at + 1];
}

function checked(name: string, reference: string, screens: Screens, replayed: boolean): number {
  const departures = departuresFrom(reference, screens, replayed ? (screen) => replayTolerant(screen) : undefined);
  if (departures.length === 0) {
    console.log(`${name}: the ${Object.keys(screens).length} screens match the reference.`);
    return 0;
  }
  console.log(`${name}: ${departures.length} value(s) depart from the reference${replayed ? ', the lists of calls read sorted, their indexes those of the sorted list' : ''}`);
  for (const departure of departures.slice(0, SHOWN)) console.log(`  ${departure}`);
  if (departures.length > SHOWN) console.log(`  … ${departures.length - SHOWN} more (REPORT_VIEWS_SHOWN=<count> shows them)`);
  console.log('Explain each one: wanted, write the reference again; unwanted, fix it.');
  return 1;
}

function written(name: string, reference: string, screens: Screens): number {
  writeReference(reference, screens);
  console.log(`${name}: ${Object.keys(screens).length} screens written to ${reference}`);
  return 0;
}

function run(argv: readonly string[]): number {
  const [command] = argv;
  const replayed = argv.includes('--replay');
  const act = command?.startsWith('write') === true ? written : (name: string, reference: string, screens: Screens) => checked(name, reference, screens, replayed);
  if (command === 'write-bench' || command === 'check-bench') return Math.max(...benchScreens().map(({ name, reference, screens }) => act(name, reference, screens)));
  const model = optionValue(argv, '--model');
  const reference = optionValue(argv, '--reference');
  const application = optionValue(argv, '--application');
  if ((command !== 'write' && command !== 'check') || model === undefined || reference === undefined) {
    console.error('usage: report-views write|check --model <frozen model> --reference <folder> [--application <name>] [--replay]\n       report-views write-bench|check-bench');
    return 2;
  }
  const frozen: unknown = JSON.parse(fs.readFileSync(path.resolve(model), 'utf8'));
  return act(path.basename(model), path.resolve(reference), frozenScreensOf(frozen, application));
}

process.exitCode = run(process.argv.slice(2));
