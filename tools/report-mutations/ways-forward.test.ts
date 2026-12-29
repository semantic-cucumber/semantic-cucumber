import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { holesSheetShown } from './holes-screen';
import { backWaysForwardShown, frontWaysForwardShown, guidanceItemsShown } from './ways-forward';

const frozen = (name: string): ReportModel => JSON.parse(fs.readFileSync(path.resolve('packages/cucumber/test/report/screen-guards/models', name), 'utf8')) as ReportModel;

describe('the readings of the call to action of a home', () => {
  const customers = frozen('demo-shop-customers.model.json');
  const storefront = frozen('demo-shop-storefront.model.json');

  it('read every card of the back with something to count', () => {
    const cards = backWaysForwardShown(customers);

    expect(cards.length).toBeGreaterThan(0);
    expect(cards.filter((card) => card.count <= 0)).toEqual([]);
  });

  it('list on the sheet of the shallow use cases as many lines as their card counts', () => {
    const shallow = backWaysForwardShown(customers).find((card) => card.kind === 'shallow')!;

    expect(guidanceItemsShown(customers, 'shallow')).toHaveLength(shallow.count);
  });

  it('read the cards of the front, and list on the sheet of a page check as many pages as its card counts', () => {
    const [card] = frontWaysForwardShown(storefront);

    expect(card).toBeDefined();
    expect(guidanceItemsShown(storefront, card!.kind)).toHaveLength(card!.count);
  });

  it('read no card of the front for a project without a front', () => {
    expect(frontWaysForwardShown(customers)).toEqual([]);
  });

  it('give each line of a sheet as the reader reads it, the same use cases as the reading of the holes sheet', () => {
    expect(guidanceItemsShown(customers, 'holes').map((line) => line.label)).toEqual(holesSheetShown(customers).map((block) => block.useCase).sort());
  });
});
