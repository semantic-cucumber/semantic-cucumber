import { spawn } from 'node:child_process';
import path from 'node:path';

/**
 * Checks the types of every project of the repository, a few at the same time: `npm run typecheck`. Every project is
 * checked, even after one has errors, and those of a project are printed together.
 */

const root = path.resolve(import.meta.dirname, '../..');
const TSC = path.join(root, 'node_modules/typescript/bin/tsc');

/** Each check holds a core or two, and hundreds of megabytes. */
const AT_ONCE = 4;

// The longest first, so that none is left to finish alone.
const PROJECTS = [
  'packages/cucumber',
  'tools/report-mutations',
  'packages/system',
  'examples/technical-bench',
  'packages/sequence-format',
  'packages/replay',
  'packages/playwright',
  'packages/otel',
  'packages/ide-views',
  'examples/technical-bench/browser',
  'examples/technical-bench/declaration-forms',
  'examples/access-requests',
  'examples/sqlite-engine',
  'apps/demo-shop/orders',
  'apps/demo-shop/inventory',
  'apps/demo-shop/notifications',
  'apps/demo-shop/customers',
  'apps/demo-shop/catalog',
  'apps/demo-shop/shipping',
  'apps/demo-shop/get-started',
  'apps/demo-shop/get-started-front',
  'apps/demo-shop/storefront',
  'apps/demo-shop/storefront/vanilla',
];

/** Whether the types of a project hold, its errors printed. */
function holds(project: string): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [TSC, '-p', path.join(project, 'tsconfig.json'), '--noEmit', '--pretty'], { cwd: root });
    const printed: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => printed.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => printed.push(chunk));
    child.on('error', (error) => printed.push(Buffer.from(error.message)));
    child.on('close', (code) => {
      console.log(`${code === 0 ? '✓' : '✗'} ${project} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
      if (code !== 0) console.error(Buffer.concat(printed).toString());
      resolve(code === 0);
    });
  });
}

const left = [...PROJECTS];
const failed: string[] = [];
async function checkThoseLeft(): Promise<void> {
  for (let project = left.shift(); project !== undefined; project = left.shift()) if (!(await holds(project))) failed.push(project);
}
await Promise.all(Array.from({ length: AT_ONCE }, checkThoseLeft));

if (failed.length > 0) {
  console.error(`Types do not hold in: ${failed.join(', ')}`);
  process.exitCode = 1;
}
