import { runReference } from './run-reference';

/** `npx tsx tools/report-reference/cli.ts write|check --model <frozen model> --reference <reference file>`. */
process.exitCode = runReference(process.argv.slice(2), {
  out: (line) => console.log(line),
  err: (line) => console.error(line),
});
