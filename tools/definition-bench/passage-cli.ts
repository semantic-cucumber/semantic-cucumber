import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { playedPassage, type BenchCase, type CaseResult, type DefinitionSource } from './passage';

/**
 * `tsx tools/definition-bench/passage-cli.ts [--project dir] [--catalogue file] [--only id] [--completed dir]`: every case of the
 * catalogue played on the bench, whose stack must be up, with the definitions the assistant writes or, with
 * `--completed`, those of a completion. Writes `reports/passage.json` (`reports/passage-completed.json`) in the bench.
 */
const { values } = parseArgs({ options: { project: { type: 'string' }, catalogue: { type: 'string' }, only: { type: 'string' }, completed: { type: 'string' } } });
const BENCH = values.project === undefined ? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../examples/definition-bench') : path.resolve(values.project);
const cases = (JSON.parse(fs.readFileSync(values.catalogue ?? path.join(BENCH, 'cases/back.json'), 'utf8')) as BenchCase[]).filter(
  (benchCase) => values.only === undefined || benchCase.id === values.only,
);
const source: DefinitionSource = values.completed === undefined ? { kind: 'assistant' } : { kind: 'completed', directory: path.resolve(values.completed) };
const results = playedPassage(BENCH, cases, source);
const output = path.join(BENCH, 'reports', source.kind === 'assistant' ? 'passage.json' : 'passage-completed.json');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, `${JSON.stringify(results, null, 2)}\n`);
for (const result of results) console.log(`${outcomeOf(result).padEnd(28)} ${result.id}`);

function outcomeOf(result: CaseResult): string {
  if (result.generation.kind !== 'written') return result.generation.kind;
  const verdict = result.trial?.verdict ?? 'notPlayed';
  const legacy = result.legacy?.verdict === 'broken' ? ', legacy broken' : '';
  return (result.compileErrors?.length ?? 0) > 0 ? `${verdict}${legacy}, does not compile` : `${verdict}${legacy}`;
}
