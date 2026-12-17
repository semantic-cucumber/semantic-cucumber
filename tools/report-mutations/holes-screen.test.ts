import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { holeProducersShown, holesCountedOnTheHome, holesScreenShown, holesSheetShown } from './holes-screen';

const frozen = (name: string): ReportModel => JSON.parse(fs.readFileSync(path.resolve('packages/cucumber/test/report/screen-guards/models', name), 'utf8')) as ReportModel;

describe('the readings of the holes screen', () => {
  const model = frozen('demo-shop-customers.model.json');
  const scenariosOf = (useCase: string): string[] => (model.scenarios ?? []).filter((scenario) => (scenario.actions ?? []).includes(useCase)).map((scenario) => scenario.label ?? scenario.scenario);

  it('read the same use cases and effects on the screen and on the sheet of the home', () => {
    expect(holesScreenShown(model).length).toBeGreaterThan(0);
    expect(holesSheetShown(model)).toEqual(holesScreenShown(model));
  });

  it('count on the home the effects of every block of the screen', () => {
    expect(holesCountedOnTheHome(model)).toBe(holesScreenShown(model).reduce((sum, block) => sum + block.effects.length, 0));
  });

  it('mark as producers only scenarios of the use case', () => {
    for (const { useCase } of holesScreenShown(model)) {
      const producers = holeProducersShown(model, useCase);

      expect(producers.length).toBeGreaterThan(0);
      expect(scenariosOf(useCase)).toEqual(expect.arrayContaining(producers));
    }
  });
});
