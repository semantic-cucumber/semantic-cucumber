import { spawnSync } from 'node:child_process';

// The adapter API is promised: a client the project writes, given to `withPush`, must read what the service pushes.
const EXPECTED_SUMMARY = '1 scenario (1 passed)';

const bench = new URL('..', import.meta.url).pathname;

function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env): { status: number | null; output: string } {
  const result = spawnSync(command, args, { cwd: bench, env, encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function playOnOwnDriver(): { status: number | null; output: string } {
  const up = run('docker', ['compose', 'up', '-d', '--build', '--wait', 'bench']);
  if (up.status !== 0) throw new Error(`The bench stack did not start:\n${up.output}`);
  try {
    return run('npx', ['cucumber-js', '--config', 'cucumber.mjs', '--profile', 'ownDriver', '--exit'], { ...process.env, NODE_OPTIONS: '--import tsx' });
  } finally {
    run('docker', ['compose', 'down', '--volumes']);
  }
}

const played = playOnOwnDriver();
if (played.status !== 0 || !played.output.includes(EXPECTED_SUMMARY)) {
  console.error(`The pushed alert was not read on the project's own push client:\n${played.output}`);
  process.exit(1);
}
console.log('The pushed alert was read on the project\'s own push client, given to withPush.');
