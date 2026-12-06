import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { DEMO_SHOP_STACK_LOCK, StackLock, withStackLock } from './stack-lock.ts';

// `tsx stack-lock-cli.ts run <holder> -- <command…>`: the command runs once the stack is free, the lock given back after.
// `tsx stack-lock-cli.ts status`: who holds the stack, if anyone.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [action, holder, separator, ...command] = process.argv.slice(2);
  const lock = new StackLock(DEMO_SHOP_STACK_LOCK);
  if (action === 'status') {
    const current = lock.holder();
    console.log(current === undefined ? 'The demo-shop stack is free.' : `Held by ${current.holder} (${current.command}) since ${current.since}, pid ${current.pid}.`);
  } else if (action === 'run' && holder !== undefined && separator === '--' && command.length > 0) {
    const waiting = {
      pollMs: 5_000,
      giveUpAfterMs: 60 * 60_000,
      onWait: (current: { holder: string; command: string; since: string }) =>
        console.error(`Waiting for the demo-shop stack, held by ${current.holder} (${current.command}) since ${current.since}…`),
    };
    const done = withStackLock(lock, holder, command.join(' '), waiting, () => spawnSync(command[0]!, command.slice(1), { stdio: 'inherit', shell: false }));
    process.exitCode = done.status ?? 1;
  } else {
    console.error('Usage: stack-lock-cli.ts run <holder> -- <command…> | status');
    process.exitCode = 2;
  }
}
