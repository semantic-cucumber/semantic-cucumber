import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Each scenario must hold the calls it made, and those only: read from mock servers that keep their history (d20).
const CATALOG = 'catalog:tokens:getToken';
const PAYMENTS = 'payments:tokens:getToken';
const CARRIER = 'carrier:tokens:getToken';
const EXPECTED: Record<string, Record<string, number>> = {
  'Each external API answers the token call sent under its own mount point': { [CATALOG]: 1, [PAYMENTS]: 1 },
  'The three external APIs answer, two under one mock server and one on its own': { [CATALOG]: 1, [PAYMENTS]: 1, [CARRIER]: 1 },
  'They answer again, each mock server having already received a call': { [CATALOG]: 1, [PAYMENTS]: 1, [CARRIER]: 1 },
  'Only the carrier answers': { [CARRIER]: 1 },
};

const bench = new URL('..', import.meta.url).pathname;
const run = spawnSync('npx', ['semantic-cucumber', 'run', '--no-serve'], { cwd: bench, encoding: 'utf8' });
if (run.status !== 0) {
  console.error(`The bench run did not pass:\n${run.stdout}${run.stderr}`);
  process.exit(1);
}

type ScenarioRun = { scenario: string; outboundCalls?: { operation: string; count: number }[]; undeclaredCalls?: unknown[] };
const scenarioRuns = (JSON.parse(readFileSync(`${bench}reports/examples-technical-bench.model.json`, 'utf8')) as { run: { runs: ScenarioRun[] } }).run.runs;
const failures = Object.entries(EXPECTED).flatMap(([scenario, expected]) => {
  const entry = scenarioRuns.find((run) => run.scenario === scenario);
  if (entry === undefined) return [`${scenario}: not in the model`];
  const recorded = Object.fromEntries((entry.outboundCalls ?? []).map(({ operation, count }) => [operation, count]));
  const problems = [];
  if (entry.outboundCalls === undefined) problems.push('no calls recorded');
  if (JSON.stringify(sorted(recorded)) !== JSON.stringify(sorted(expected))) problems.push(`calls ${JSON.stringify(sorted(recorded))}, expected ${JSON.stringify(sorted(expected))}`);
  if ((entry.undeclaredCalls ?? []).length > 0) problems.push(`undeclared calls ${JSON.stringify(entry.undeclaredCalls)}`);
  return problems.map((problem) => `${scenario}: ${problem}`);
});

if (failures.length > 0) {
  console.error(`The calls recorded per scenario are wrong:\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('Each scenario holds the calls it made on each mock server, and those only.');

function sorted(calls: Record<string, number>): [string, number][] {
  return Object.entries(calls).sort(([left], [right]) => left.localeCompare(right));
}
