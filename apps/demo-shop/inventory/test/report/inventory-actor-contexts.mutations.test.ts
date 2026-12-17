import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { mutateInPlace } from '../../../../../tools/report-mutations/scenario-mutation';
import { staticModelOf } from '../../../../../tools/report-mutations/static-model';

describe('the context of a scenario with two actors', () => {
  it('puts the warehouse operator who acts under their own roles, and the role the scenario gives an internal service under that service', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-two-actors-'));
    try {
      fs.cpSync(path.resolve('apps/demo-shop/inventory/test/integration'), copy, { recursive: true, filter: (source) => !source.includes('node_modules') });
      const restock = path.join(copy, 'features/stock/restock.feature');
      const { text, mutantName } = mutateInPlace(
        fs.readFileSync(restock, 'utf8'),
        'The warehouse announces the next delivery',
        [{ kind: 'adding', step: 'And an internal service is allowed to reserve stock' }],
        'two-actors',
      );
      fs.writeFileSync(restock, text);

      const model = staticModelOf(copy, '@demo-shop/inventory');
      const branch = model.actions
        .find((action) => action.name === 'Restock a product')
        ?.branches.find((candidate) => candidate.played.some((played) => played.scenario === mutantName));

      expect(branch).toMatchObject({ actor: 'warehouse operator', roles: [], rolesExplicit: false });
      expect(model.scenarios.find((scenario) => scenario.scenario === mutantName)?.rolesByActor).toEqual({ 'internal service': ['reserve'] });
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
  });

  it('keeps the signed-out state of an internal service on that service, off the branch and the cases of the warehouse operator who acts', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-signed-out-other-'));
    try {
      fs.cpSync(path.resolve('apps/demo-shop/inventory/test/integration'), copy, { recursive: true, filter: (source) => !source.includes('node_modules') });
      const restock = path.join(copy, 'features/stock/restock.feature');
      const { text, mutantName } = mutateInPlace(
        fs.readFileSync(restock, 'utf8'),
        'The warehouse announces the next delivery',
        [{ kind: 'adding', step: 'And an internal service presents no credentials' }],
        'signed-out-other',
      );
      fs.writeFileSync(restock, text);

      const model = staticModelOf(copy, '@demo-shop/inventory');
      const restockUseCase = model.actions.find((action) => action.name === 'Restock a product');
      const branch = restockUseCase?.branches.find((candidate) => candidate.played.some((played) => played.scenario === mutantName));

      expect(model.scenarios.find((scenario) => scenario.scenario === mutantName)?.actors).toContain('internal service');
      expect(branch).toMatchObject({ actor: 'warehouse operator', authentications: [] });
      expect(restockUseCase?.cases.flatMap((entry) => entry.authentications)).not.toContain('no credentials');
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
  });
});
