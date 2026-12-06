import { spawnSync } from 'node:child_process';

// A refused channel must fail only the scenario that reads it, naming the refusal, and the end of the run must say it.
const EXPECTED_SUMMARY = '2 scenarios (1 failed, 1 passed)';
const EXPECTED_CAUSE = 'refused the connection (401). Nothing pushed in this scenario can be checked';
const EXPECTED_NOTICE = '2 scenarios ran without observing the push channel';

const bench = new URL('..', import.meta.url).pathname;

function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env): { status: number | null; output: string } {
  const result = spawnSync(command, args, { cwd: bench, env, encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function playRefusedChannelScenarios(): { status: number | null; output: string } {
  const up = run('docker', ['compose', 'up', '-d', '--build', '--wait', 'bench']);
  if (up.status !== 0) throw new Error(`The bench stack did not start:\n${up.output}`);
  try {
    return run('npx', ['cucumber-js', '--config', 'cucumber.mjs', '--profile', 'refusedChannel', '--exit'], {
      ...process.env,
      NODE_OPTIONS: '--import tsx',
      SEMANTIC_CUCUMBER_LOCALE: 'en',
    });
  } finally {
    run('docker', ['compose', 'down', '--volumes']);
  }
}

const played = playRefusedChannelScenarios();
for (const [expected, problem] of [
  [EXPECTED_SUMMARY, 'The refused channel failed more than the scenario that reads it, or none'],
  [EXPECTED_CAUSE, 'The check on the refused channel failed without naming the refusal'],
  [EXPECTED_NOTICE, 'The end of the run did not say which scenarios went without the channel'],
] as const) {
  if (!played.output.includes(expected)) {
    console.error(`${problem}:\n${played.output}`);
    process.exit(1);
  }
}
console.log('The refused channel failed only the check that reads it, naming the refusal.');
