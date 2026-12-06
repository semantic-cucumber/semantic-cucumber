import { spawnSync } from 'node:child_process';

// The scenario must fail, and say why: a green run, or a failure that does not name the cut, is the defect (111 · F6).
const EXPECTED_CAUSE = 'closed: the server ended the stream. It closed at';
const EXPECTED_SUMMARY = '1 scenario (1 failed)';

const bench = new URL('..', import.meta.url).pathname;

function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env): { status: number | null; output: string } {
  const result = spawnSync(command, args, { cwd: bench, env, encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function playCutScenario(): { status: number | null; output: string } {
  const up = run('docker', ['compose', 'up', '-d', '--build', '--wait', 'bench']);
  if (up.status !== 0) throw new Error(`The bench stack did not start:\n${up.output}`);
  try {
    return run('npx', ['cucumber-js', '--config', 'cucumber.mjs', '--profile', 'cut', '--exit'], {
      ...process.env,
      NODE_OPTIONS: '--import tsx',
    });
  } finally {
    run('docker', ['compose', 'down', '--volumes']);
  }
}

const played = playCutScenario();
if (!played.output.includes(EXPECTED_SUMMARY)) {
  console.error(`The cut scenario was not played alone, or did not fail:\n${played.output}`);
  process.exit(1);
}
if (played.status === 0) {
  console.error('The cut scenario passed: a dropped push channel was read as a silence.');
  process.exit(1);
}
if (!played.output.includes(EXPECTED_CAUSE)) {
  console.error(`The cut scenario failed without naming the cut:\n${played.output}`);
  process.exit(1);
}
console.log('The cut scenario failed as it must, naming the cut.');
