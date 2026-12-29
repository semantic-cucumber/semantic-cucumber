#!/usr/bin/env node
import { EXIT_CODE, exitsOnceDone, main, servesInThisProcess, terminalConsole } from '../dist/cli/main.js';

// `run` goes on serving the report after its code: exiting would close the page it just opened.
const argv = process.argv.slice(2);

function failedUnexpectedly(error) {
  console.error(error);
  process.exit(EXIT_CODE.internalError);
}

// The reader left (`| head`), or the terminal was closed: the command goes on, a run still has its environment to tear down.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error) => {
    if (error.code !== 'EPIPE' && error.code !== 'EIO') throw error;
  });
}
// Under `run`, Cucumber listens for what the suite's own code leaves uncaught: it belongs to the step that plays.
if (argv[0] !== 'run') process.on('uncaughtException', failedUnexpectedly);
new Promise((resolve) => resolve(main(argv, terminalConsole()))).then((code) => {
  // A command the library failed may hold anything open.
  if (code === EXIT_CODE.internalError) process.exit(code);
  // A run that confided its report to the server already running has nothing left to hold.
  if (argv[0] === 'lsp' || exitsOnceDone(argv, process.env, process.stdout.isTTY === true) || (argv[0] === 'run' && !servesInThisProcess())) process.exit(code);
  process.exitCode = code;
}).catch(failedUnexpectedly);
