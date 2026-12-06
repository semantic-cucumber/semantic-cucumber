import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CELLS, CONTROL_CELLS, DRIVER_CELLS, FRONT_CELLS, OTEL_CELLS, selectedCells } from './cells';
import { findPnpm, installedNodes, packLibrary, runCell, startEngines, stopEngines } from './runner';
import { parseOptions } from './toolchain';
import { summaryTable, type CellVerdict } from './verdict';

/**
 * The compatibility matrix: `npx tsx tools/compat-matrix/cli.ts [cell filters…] [--work <dir>] [--no-build] [--drivers] [--otel] [--front]`.
 * Each cell is a project of its own, installed from the archives `npm pack` writes; its verdict lands in
 * `<work>/verdicts/<cell>.json`, the logs of its checks in `<work>/logs/`, the table in `<work>/summary.md`.
 */
function main(argv: string[]): number {
  const options = parseOptions(argv);
  const work = options.work ?? path.join(os.tmpdir(), 'semantic-cucumber-compat');
  fs.mkdirSync(path.join(work, 'verdicts'), { recursive: true });

  const packs = packLibrary(work, options.build);
  const nodes = installedNodes();
  const pnpm = findPnpm(nodes);
  const verdicts: CellVerdict[] = [];
  // A cell that loads the clients, or whose service writes to MySQL, needs containers: it plays when asked.
  const playable = [
    ...[...CELLS, ...CONTROL_CELLS, ...DRIVER_CELLS].filter((cell) => options.drivers || cell.clients === undefined),
    ...(options.otel ? OTEL_CELLS : []),
    ...(options.front ? FRONT_CELLS : []),
  ];
  const cells = selectedCells(playable, options.filters);
  const withDrivers = cells.some((cell) => cell.clients !== undefined);
  const withEngines = withDrivers || cells.some((cell) => cell.otel !== undefined);
  if (withEngines) startEngines(withDrivers ? [] : ['mysql']);
  try {
    for (const cell of cells) {
      console.log(`… ${cell.id}`);
      const verdict = runCell(cell, packs, work, nodes, pnpm);
      fs.writeFileSync(path.join(work, 'verdicts', `${cell.id}.json`), `${JSON.stringify({ cell, ...verdict }, null, 2)}\n`);
      console.log(`  ${verdict.status}${verdict.reason === undefined ? '' : `: ${verdict.reason}`}`);
      verdicts.push(verdict);
    }
  } finally {
    if (withEngines) stopEngines();
  }

  const table = summaryTable(verdicts);
  fs.writeFileSync(path.join(work, 'summary.md'), `${table}\n`);
  console.log(`\n${table}\n\n${work}`);
  return verdicts.some((verdict) => verdict.status === 'fail') ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
