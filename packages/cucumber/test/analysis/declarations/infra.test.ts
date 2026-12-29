import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPOSITORY_ROOT } from '../../package-paths';
import { check } from '../../../src/model/check';
import { readInfra } from '../../../src/analysis/declarations/infra';

const init = (infra: string) => ["import { initSemantics, front, back } from '@semantic-cucumber/cucumber';", '', 'initSemantics({', '  actors: { customer: Customer },', `  ${infra},`, '});'].join('\n');

describe('the infra a project builds', () => {
  it('reads the builder of the infra given in place, through its chain', () => {
    expect(readInfra([{ file: '/p/semantics/init.ts', source: init("infra: back({ baseUrl: 'http://localhost:3001' }).withDatabase({ url })") }])).toEqual({ initFile: '/p/semantics/init.ts', shape: 'back' });
  });

  it('follows an infra given by name to its constant, in the same file', () => {
    const source = `${init('infra: browser')}\nconst browser = front({ baseUrl: 'http://localhost:4200' }).withExternalApis(api);\n`;

    expect(readInfra([{ file: '/p/semantics/init.ts', source }])).toEqual({ initFile: '/p/semantics/init.ts', shape: 'front' });
  });

  it('follows a shorthand infra to the module it is imported from', () => {
    const source = `import { built as infra } from './infra';\n${init('infra')}`;
    const module = "export const built = front({ baseUrl: 'http://localhost:4200' });\n";

    expect(readInfra([
      { file: '/p/semantics/init.ts', source },
      { file: '/p/semantics/infra.ts', source: module },
    ])).toEqual({ initFile: '/p/semantics/init.ts', shape: 'front' });
  });

  it('follows an infra to a module of the project the analysis did not read, a front that imports no step library', () => {
    const source = `import { infra } from './browser';\n${init('infra')}`;
    const modules = new Map([['/p/semantics/browser.ts', "import { front } from '@semantic-cucumber/system';\n\nexport const infra = front({ baseUrl: 'http://localhost:4200' });\n"]]);

    expect(readInfra([{ file: '/p/semantics/init.ts', source }], (file) => modules.get(file))).toEqual({ initFile: '/p/semantics/init.ts', shape: 'front' });
  });

  it('leaves the shape unknown when the module an infra comes from is nowhere in the project', () => {
    const source = `import { infra } from './browser';\n${init('infra')}`;

    expect(readInfra([{ file: '/p/semantics/init.ts', source }], () => undefined)).toEqual({ initFile: '/p/semantics/init.ts' });
  });

  it('reads the builder an infra built later returns, once its containers run', () => {
    const later = "infra: async () => {\n    const { databaseUrl } = await startContainers();\n    return back({ baseUrl: 'http://localhost:3011' }).withDatabase({ url: databaseUrl });\n  }";

    expect(readInfra([{ file: '/p/semantics/init.ts', source: init(later) }])).toEqual({ initFile: '/p/semantics/init.ts', shape: 'back' });
  });

  it.each([
    ['returned at once by a function', init('infra: async () => front({ url })')],
    ['returned at once by a function that says its type', init('infra: async (): Promise<Infra> => front({ url })')],
    ['held by a constant that says its type', `${init('infra')}\nconst infra: Front = front({ url });\n`],
  ])('reads the builder of an infra %s', (_form, source) => {
    expect(readInfra([{ file: '/p/semantics/init.ts', source }])?.shape).toBe('front');
  });

  it('knows the file that calls initSemantics even when its infra cannot be read', () => {
    expect(readInfra([{ file: '/p/semantics/init.ts', source: init('infra: makeInfra()') }])).toEqual({ initFile: '/p/semantics/init.ts' });
  });

  it('reads nothing in a project that calls no initSemantics', () => {
    expect(readInfra([{ file: '/p/semantics/x.ts', source: '// initSemantics({ infra: front() })\nexport const x = 1;\n' }])).toBeUndefined();
  });

  it('is part of what the analysis gives an editor', () => {
    const root = path.join(REPOSITORY_ROOT, 'apps/demo-shop/customers/test/integration');

    expect(check({ root }).editor.infra).toEqual({ initFile: path.join(root, 'semantics/init.ts'), shape: 'back' });
  });

  it('tells an editor that a project whose infra lives in a module of its own is a front', () => {
    const root = path.join(REPOSITORY_ROOT, 'apps/demo-shop/storefront/test/integration');

    expect(check({ root }).editor.infra).toEqual({ initFile: path.join(root, 'semantics/init.ts'), shape: 'front' });
  });
});
