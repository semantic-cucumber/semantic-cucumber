import { describe, expect, it } from 'vitest';
import { CELLS, CONTROL_CELLS, DRIVER_CELLS, FRONT_CELLS, OTEL_CELLS, isFeasible, selectedCells, uncoveredPairs, type Cell } from './cells';

describe('the cells of the compatibility matrix', () => {
  it('play every feasible pair of values of two axes at least once', () => {
    expect(uncoveredPairs(CELLS)).toEqual([]);
  });

  it('are each a project that could be set up', () => {
    expect(CELLS.filter((cell) => !isFeasible(cell)).map((cell) => cell.id)).toEqual([]);
  });

  it('each have an id of their own, control, driver, otel and front cells included', () => {
    const all = [...CELLS, ...CONTROL_CELLS, ...DRIVER_CELLS, ...OTEL_CELLS, ...FRONT_CELLS];

    expect(new Set(all.map((cell) => cell.id)).size).toBe(all.length);
  });

  it('are sound projects, the control cells apart', () => {
    expect(CELLS.filter((cell) => cell.control !== undefined)).toEqual([]);
    expect(CONTROL_CELLS.every((cell) => cell.control !== undefined)).toBe(true);
    expect(DRIVER_CELLS.filter((cell) => cell.control !== undefined)).toEqual([]);
    expect(OTEL_CELLS.filter((cell) => (cell.control !== undefined && cell.otel !== 'alongside') || !isFeasible(cell))).toEqual([]);
    expect(FRONT_CELLS.filter((cell) => cell.control !== undefined || !isFeasible(cell))).toEqual([]);
  });

  it('start the instrumented service as ESM and as CommonJS, under npm and under pnpm', () => {
    const played = (axis: 'module' | 'packageManager'): string[] => [...new Set(OTEL_CELLS.map((cell) => cell[axis]))].sort();

    expect(played('module')).toEqual(['cjs', 'esm']);
    expect(played('packageManager')).toEqual(['npm', 'pnpm']);
    expect(OTEL_CELLS.every((cell) => cell.otel !== undefined)).toBe(true);
  });

  it('drive the browser from ESM and CommonJS, under npm and pnpm, with Playwright at its floor and its newest', () => {
    const played = (axis: 'module' | 'packageManager' | 'front'): string[] => [...new Set(FRONT_CELLS.map((cell) => String(cell[axis])))].sort();

    expect(played('module')).toEqual(['cjs', 'esm']);
    expect(played('packageManager')).toEqual(['npm', 'pnpm']);
    expect(played('front')).toEqual(['highest', 'lowest']);
  });

  it('try the instrumentation beside a service that starts its own OpenTelemetry', () => {
    expect(OTEL_CELLS.some((cell) => cell.otel === 'alongside')).toBe(true);
  });

  it('name the pair a cell missing from the table would leave unplayed', () => {
    const withoutNode26Native = CELLS.filter((cell) => !(cell.node === 26 && cell.loader === 'native'));

    expect(uncoveredPairs(withoutNode26Native)).toContain('node=26 + loader=native');
  });
});

describe('a project that could not be set up', () => {
  it('is ts-node on an ESM project, or with the bundler resolution', () => {
    expect(isFeasible({ loader: 'ts-node', module: 'esm' })).toBe(false);
    expect(isFeasible({ loader: 'ts-node', resolution: 'bundler' })).toBe(false);
  });

  it('is compiled CommonJS under the bundler resolution, which ESM alone allows', () => {
    expect(isFeasible({ loader: 'compiled', module: 'cjs', resolution: 'bundler' })).toBe(false);
    expect(isFeasible({ loader: 'compiled', module: 'esm', resolution: 'bundler' })).toBe(true);
  });
});

describe('the cells a run plays', () => {
  const cells: Cell[] = [
    { id: 'n22-esm-tsx', node: 22, module: 'esm', loader: 'tsx', resolution: 'nodenext', packageManager: 'npm', cucumber: '10' },
    { id: 'n24-cjs-tsnode', node: 24, module: 'cjs', loader: 'ts-node', resolution: 'node10', packageManager: 'npm', cucumber: '10' },
  ];

  it('are all of them without a filter', () => {
    expect(selectedCells(cells, []).map((cell) => cell.id)).toEqual(['n22-esm-tsx', 'n24-cjs-tsnode']);
  });

  it('are those whose id contains a filter', () => {
    expect(selectedCells(cells, ['tsnode']).map((cell) => cell.id)).toEqual(['n24-cjs-tsnode']);
  });
});

describe('the driver cells', () => {
  it('load the clients both ways, with both package managers, on every Node, at both ends of the range and the major between', () => {
    const values = <K extends keyof Cell>(key: K): Set<Cell[K]> => new Set(DRIVER_CELLS.map((cell) => cell[key]));

    expect(values('module')).toEqual(new Set(['esm', 'cjs']));
    expect(values('packageManager')).toEqual(new Set(['npm', 'pnpm']));
    expect(values('node')).toEqual(new Set([22, 24, 26]));
    expect(values('clients')).toEqual(new Set(['lowest', 'middle', 'highest']));
  });

  it('run their check from source, never from a build, and are sound projects', () => {
    expect(DRIVER_CELLS.filter((cell) => cell.loader === 'compiled' || !isFeasible(cell))).toEqual([]);
  });
});
