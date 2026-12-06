import { spawnSync } from 'node:child_process';

// tui-test 0.1.0 tracks no exit code for a program it runs: this wrapper keeps the terminal and prints it.
const { status } = spawnSync(process.execPath, process.argv.slice(2), { stdio: 'inherit' });
process.stdout.write(`\nexit code: ${status ?? 1}\n`);
