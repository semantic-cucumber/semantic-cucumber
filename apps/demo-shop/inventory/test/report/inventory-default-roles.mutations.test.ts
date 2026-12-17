import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { staticModelOf } from '../../../../../tools/report-mutations/static-model';

describe('the default roles of an actor declared with the namespace form', () => {
  it('gives the warehouse operator the role their class declares, in the branch and in the contexts of the use case', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-default-roles-'));
    try {
      fs.cpSync(path.resolve('apps/demo-shop/inventory/test/integration'), copy, { recursive: true, filter: (source) => !source.includes('node_modules') });
      const actor = path.join(copy, 'semantics/actors/warehouse-operator.actor.ts');
      const declaration = fs.readFileSync(actor, 'utf8');
      expect(declaration).toContain('extends Actors.Human {');
      fs.writeFileSync(actor, declaration.replace('extends Actors.Human {', "extends Actors.Human {\n  roles = ['warehouse'];"));

      const restock = staticModelOf(copy, '@demo-shop/inventory').actions.find((action) => action.name === 'Restock a product');
      if (restock === undefined) throw new Error('the use case « Restock a product » is missing from the model');
      const operatorSettings = restock.branches
        .filter((branch) => branch.actor === 'warehouse operator')
        .map(({ roles, rolesExplicit }) => ({ roles, rolesExplicit }));

      expect(operatorSettings).not.toHaveLength(0);
      expect(operatorSettings).toEqual(operatorSettings.map(() => ({ roles: ['warehouse'], rolesExplicit: false })));
      expect(restock.contexts).toContainEqual(
        expect.objectContaining({ actor: 'warehouse operator', roles: ['warehouse'], rolesExplicit: false }),
      );
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
  });
});
