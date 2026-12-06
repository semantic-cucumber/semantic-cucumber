import { readFileSync } from 'node:fs';

import { trialVerdicts, type CucumberFeature } from './trial-verdicts';

/** `tsx tools/definition-bench/cli.ts <cucumber.json>`: each family and its verdict; exits 1 unless every family is sound. */
const [reportPath] = process.argv.slice(2);
if (reportPath === undefined) {
  console.error('Usage: tsx tools/definition-bench/cli.ts <cucumber JSON report>');
  process.exit(2);
}
const verdicts = trialVerdicts(JSON.parse(readFileSync(reportPath, 'utf8')) as CucumberFeature[]);
for (const { family, verdict, effect, withheld } of verdicts) {
  console.log(`${verdict.padEnd(11)} ${family.padEnd(18)} effect: ${effect?.status ?? '-'}  withheld: ${withheld?.status ?? '-'}`);
  if (verdict !== 'sound') {
    for (const [trial, outcome] of [['effect', effect], ['withheld', withheld]] as const) {
      if (outcome?.message !== undefined) console.log(`    ${trial}: ${outcome.message.split('\n')[0]}`);
    }
  }
}
process.exit(verdicts.every((verdict) => verdict.verdict === 'sound') ? 0 : 1);
