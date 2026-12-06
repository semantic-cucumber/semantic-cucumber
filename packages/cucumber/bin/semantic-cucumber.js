#!/usr/bin/env node
import { exitsOnceDone, main, servesInThisProcess, terminalConsole } from '../dist/cli/main.js';

// `run` goes on serving the report after its code: exiting would close the page it just opened.
const argv = process.argv.slice(2);
Promise.resolve(
  main(argv, terminalConsole()),
).then((code) => {
  // A run that confided its report to the server already running has nothing left to hold.
  if (argv[0] === 'lsp' || exitsOnceDone(argv, process.env, process.stdout.isTTY === true) || (argv[0] === 'run' && !servesInThisProcess())) process.exit(code);
  process.exitCode = code;
});
