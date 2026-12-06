import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { frozenFactsNamed } from '../../packages/cucumber/test/report/invariants/bench-models';
import { benchApplicationOf } from './bench';
import { REPORT_URL, runEndScreenOf } from './run-end-screen';

const catalog = frozenFactsNamed('demo-shop-catalog.model.json');

describe('the end of a run, in the net of the views', () => {
  it('ends, in each language, on the one link to the report', () => {
    const screen = runEndScreenOf(catalog, 'demo-shop');

    expect(screen?.en.at(-1)).toBe(`Your report: ${REPORT_URL}`);
    expect(screen?.fr.at(-1)).toBe(`Votre rapport : ${REPORT_URL}`);
  });

  it('says the verdict on the line before the link, apart from the report section', () => {
    const lines = runEndScreenOf(catalog, 'demo-shop')?.en ?? [];

    expect(lines.slice(-5, -2)).toEqual(['Report', '  Model: reports/demo-shop-catalog.model.json', '']);
    expect(lines.at(-2)).toMatch(/^✔ \d+ scenarios passed/);
  });

  it('is nothing for a model frozen before any run of its project', () => {
    const { run: _run, ...beforeAnyRun } = catalog;

    expect(runEndScreenOf(beforeAnyRun)).toBeNull();
  });
});

describe('the application a project of the bench declares', () => {
  const declared = (folder: string) => (JSON.parse(fs.readFileSync(path.join(__dirname, '../..', folder, 'semantic-cucumber.json'), 'utf8')) as { application?: string }).application;

  it('is the one its semantic-cucumber.json names', () => {
    expect(benchApplicationOf('demo-shop-orders')).toBe(declared('apps/demo-shop/orders'));
    expect(benchApplicationOf('demo-shop-storefront')).toBe(declared('apps/demo-shop/storefront'));
    expect(benchApplicationOf('examples-technical-bench')).toBe(declared('examples/technical-bench'));
    expect(benchApplicationOf('examples-technical-bench-browser')).toBe(declared('examples/technical-bench/browser'));
  });
});
