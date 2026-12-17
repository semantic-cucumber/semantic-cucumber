import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { staticModelOf } from '../../../../../tools/report-mutations/static-model';

describe('a use case whose description holds a digit', () => {
  it('is played by its scenarios under its description, as declared', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-use-case-description-'));
    try {
      fs.cpSync(path.resolve('apps/demo-shop/inventory/test/integration'), copy, { recursive: true, filter: (source) => !source.includes('node_modules') });
      const useCases = path.join(copy, 'semantics/domains/stock/use-cases.ts');
      const declaration = fs.readFileSync(useCases, 'utf8');
      expect(declaration).toContain("description: 'Restock a product',");
      fs.writeFileSync(useCases, declaration.replace("description: 'Restock a product',", "description: 'Restock a B2B product',"));

      const model = staticModelOf(copy, '@demo-shop/inventory');
      const restock = model.actions.find((action) => action.name === 'Restock a B2B product');
      if (restock === undefined) throw new Error('the use case « Restock a B2B product » is missing from the model');

      expect(restock.branches).not.toHaveLength(0);
      expect(model.scenarios.flatMap((scenario) => scenario.actions)).toContain('Restock a B2B product');
      expect(model.scenarios.flatMap((scenario) => scenario.actions)).not.toContain(':id');
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
  });
});
