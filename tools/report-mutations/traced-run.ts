import path from 'node:path';

import { integrationRootOf, playSuite } from './suite-run';

/**
 * Plays a demo-shop suite once with its service instrumented, its report in the service's own `reports/`:
 * what the site's captures read for the sequence diagrams. `tsx traced-run.ts apps/demo-shop/orders [--stack mysql,kafka]`.
 */
const [folder, flag, stack] = process.argv.slice(2);
if (folder === undefined || (flag !== undefined && (flag !== '--stack' || stack === undefined))) {
  throw new Error('Usage: traced-run.ts <service folder> [--stack <stack>]');
}
const service = path.resolve(folder);
const model = playSuite({
  service,
  integrationBase: path.join(service, integrationRootOf(service)),
  reports: path.join(service, 'reports'),
  targets: [],
  traced: true,
  ...(stack === undefined ? {} : { stack }),
});
const traced = Object.values(model.execution?.byScenario ?? {}).filter((run) => run.sequence !== undefined).length;
console.log(`${model.project}: ${traced} scenario(s) traced; the report is in ${path.join(service, 'reports')}.`);
