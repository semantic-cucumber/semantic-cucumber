import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AmbiguousSemanticsError, readSemanticsLayout } from '../../../src/authoring/templates/layout';
import { INIT_SOURCE, projectWith } from '../../entry-points/cli/generate/fixtures';

describe('finding where the declarations live', () => {
  it('finds semantics/ by its init.ts, from the repository root', () => {
    const root = projectWith({
      'test/integration/semantics/init.ts': INIT_SOURCE,
      'test/integration/semantics/domains/ordering/views/orders.db.ts': '',
      'test/integration/semantics/systems/audit.db.ts': '',
    });
    const layout = readSemanticsLayout(root);

    expect(layout.semanticsDir).toBe(path.join(root, 'test/integration/semantics'));
    expect(layout.domains).toEqual(['ordering']);
    expect(layout.databaseViews.map((view) => [view.name, view.domain])).toEqual([
      ['audit', undefined],
      ['orders', 'ordering'],
    ]);
  });

  it('starts semantics/ at the root of a project that has none yet', () => {
    const root = projectWith({ 'package.json': '{}' });
    expect(readSemanticsLayout(root)).toMatchObject({ semanticsDir: path.join(root, 'semantics'), domains: [] });
    expect(readSemanticsLayout(root).initFile).toBeUndefined();
  });

  it('refuses to choose between two semantics/ folders', () => {
    const root = projectWith({ 'a/semantics/init.ts': INIT_SOURCE, 'b/semantics/init.ts': INIT_SOURCE });
    expect(() => readSemanticsLayout(root)).toThrow(AmbiguousSemanticsError);
  });
});
