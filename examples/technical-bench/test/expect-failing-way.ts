import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// The default way must pass and the other way fail: a green run, or another failure, plays something else than the case (195 · E1).
const SCENARIO = 'The echo of a query read by one of its ways';
const FAILING_WAY = `${SCENARIO} · via a lost query, failing on purpose`;
const REPORTS = 'reports/failing-way';

const bench = new URL('..', import.meta.url).pathname;
const run = spawnSync('npx', ['semantic-cucumber', 'run', '--profile', 'failingWay', '--tags', '@failing-way', '--reports', REPORTS, '--no-serve'], { cwd: bench, encoding: 'utf8' });
if (run.status === 0) {
  console.error(`The run passed, though one way fails on purpose:\n${run.stdout}${run.stderr}`);
  process.exit(1);
}

type ScenarioRun = { scenario: string; status: string };
const runs = (JSON.parse(readFileSync(`${bench}${REPORTS}/examples-technical-bench.model.json`, 'utf8')) as { run: { runs: ScenarioRun[] } }).run.runs;
const statusOf = (scenario: string) => runs.find((played) => played.scenario === scenario)?.status;
const played = { byDefault: statusOf(SCENARIO), otherWay: statusOf(FAILING_WAY), executions: runs.length };
if (played.byDefault !== 'passed' || played.otherWay !== 'failed' || played.executions !== 2) {
  console.error(`Expected the default way passed, the other way failed, two executions; got ${JSON.stringify(played)}:\n${run.stdout}${run.stderr}`);
  process.exit(1);
}
console.log('The default way passed and the other way failed, as they must.');
