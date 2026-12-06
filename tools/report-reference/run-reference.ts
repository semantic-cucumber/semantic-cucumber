import fs from 'node:fs';
import path from 'node:path';
import { readReportModelFile } from '../../packages/cucumber/src/model/facts/run/frozen-model';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { describeDiff, diffFacts, isEmptyDiff } from './fact-diff';
import { modelFacts } from './model-facts';
import { readReference, writeReference } from './reference-file';

export interface ReferenceConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

const USAGE = 'usage: report-reference write|check --model <frozen model> --reference <reference file>';

/** `write` accepts the model's facts as the reference; `check` says how the model departs from it. */
export function runReference(argv: readonly string[], console: ReferenceConsole): number {
  const [command] = argv;
  const model = optionValue(argv, '--model');
  const reference = optionValue(argv, '--reference');
  if ((command !== 'write' && command !== 'check') || model === undefined || reference === undefined) {
    console.err(USAGE);
    return 2;
  }

  const modelFile = path.resolve(model);
  const referenceFile = path.resolve(reference);
  const missing = [modelFile, ...(command === 'check' ? [referenceFile] : [])].find((file) => !fs.existsSync(file));
  if (missing !== undefined) {
    console.err(`No such file: ${missing}`);
    return 2;
  }

  const frozen = readReportModelFile(modelFile);
  const facts = modelFacts(frozen);

  if (command === 'write') {
    writeReference(referenceFile, { version: 1, project: frozen.project, facts });
    console.out(`${facts.length} facts written to ${referenceFile}`);
    return 0;
  }

  const diff = diffFacts(readReference(referenceFile).facts, facts);
  if (isEmptyDiff(diff)) {
    console.out(`The report matches the reference (${facts.length} facts).`);
    return 0;
  }
  console.out(`The report departs from the reference: ${diff.appeared.length} facts appeared, ${diff.disappeared.length} disappeared.`);
  for (const line of describeDiff(diff)) console.out(line);
  console.out('Explain each one: wanted, write the reference again; unwanted, fix it.');
  return 1;
}

function optionValue(argv: readonly string[], option: string): string | undefined {
  const at = argv.indexOf(option);
  return at === -1 ? undefined : argv[at + 1];
}
