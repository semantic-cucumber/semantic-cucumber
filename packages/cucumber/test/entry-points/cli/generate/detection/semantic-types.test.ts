import { describe, expect, it } from 'vitest';
import { generatedTypeNames, semanticTypesDrift, semanticTypesSource, suiteParameterTypes } from '../../../../../src/entry-points/cli/generate/detection/semantic-types';

const init = `
import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { Customer, GuestCustomer as Guest, Merchandiser } from './actors';
// import { Ghost } from './ghost';

initSemantics({
  actors: {
    customer: Customer,
    merchandiser: Merchandiser,
    'guest customer': Guest,
    visitor: Actors.Anonymous,
  },
});
`;

describe('semanticTypesSource', () => {
  // Imported as Actors beside the augmentation of its own package, the name was shadowed by it: unused for one compiler, unresolved for another.
  it('augments SemanticTypes with each actor, imported from where init.ts imports it, a library name under an alias of its own', () => {
    expect(semanticTypesSource(init)).toBe(
      [
        '// Kept in step with init.ts by run, check and generate. Do not edit; commit it.',
        "import type { Customer, Guest, Merchandiser } from './actors';",
        "import type { Actors as LibraryActors } from '@semantic-cucumber/cucumber';",
        '',
        "declare module '@semantic-cucumber/cucumber' {",
        '  interface SemanticActors {',
        '    customer: InstanceType<typeof Customer>;',
        '    merchandiser: InstanceType<typeof Merchandiser>;',
        "    'guest customer': InstanceType<typeof Guest>;",
        '    visitor: InstanceType<typeof LibraryActors.Anonymous>;',
        '  }',
        '',
        '  interface SemanticTypesLoaded {',
        '    loaded: true;',
        '  }',
        '}',
        '',
        'export {};',
        '',
      ].join('\n'),
    );
  });

  it('marks the types as loaded, to tell a forgotten semantics/ from a typo', () => {
    expect(semanticTypesSource(init)).toContain('interface SemanticTypesLoaded {\n    loaded: true;');
  });

  it('reuses init.ts’s indentation, to pass the project’s formatter', () => {
    const fourSpaces = "import { Customer } from './actors';\n\ninitSemantics({\n    actors: { customer: Customer },\n});\n";

    expect(semanticTypesSource(fourSpaces)).toContain('\n    interface SemanticActors {\n        customer: InstanceType<typeof Customer>;\n    }');
  });

  it('says what it cannot type rather than guessing an import', () => {
    expect(semanticTypesSource("initSemantics({ actors: { ghost: Ghost } });")).toContain('ghost: unknown; // Ghost: not imported by init.ts');
  });
});

describe('semanticTypesSource — the message factories', () => {
  it('names each factory a channel declares, from init.ts or from where the infra is declared', () => {
    const withBus = `import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

initSemantics({
  actors: {},
  infra: back({ baseUrl }).withBus({ url, messageFactories: { customers: (eventName, payload) => ({ type: eventName, payload }) } }),
});
`;
    const browser = `export const infra = front({ baseUrl }).withPush('websocket', { url: '**/live', messageFactories: { relay: toRelay } });`;

    expect(semanticTypesSource(withBus, [browser])).toContain(['  interface SemanticMessageFactories {', '    customers: true;', '    relay: true;', '  }'].join('\n'));
  });

  it('writes no factory interface for a suite that declares none', () => {
    expect(semanticTypesSource(init)).not.toContain('SemanticMessageFactories');
  });
});

describe('suiteParameterTypes', () => {
  it('types a suite type from its transformer, guessing nothing', () => {
    const types = suiteParameterTypes([
      `defineParameterType({ name: 'sku', regexp: /[a-z-]+/, transformer: (sku: string) => sku });`,
      `defineParameterType({ name: 'verb', regexp: /GET|POST/ });`,
      `defineParameterType({ name: 'count', regexp: /\\d+/, transformer: (value) => Number.parseInt(value, 10) });`,
      `defineParameterType({ name: 'ago', regexp: /\\d+ days ago/, transformer: (value) => daysAgo(value) });`,
      `defineParameterType({ name: 'account', regexp: /a|b/, transformer: (account: string): string => idOf(account) });`,
    ]);

    expect(Object.fromEntries(types)).toEqual({ sku: 'string', verb: 'string', count: 'number', ago: 'unknown', account: 'string' });
  });

  it('only names a type it could not read: the suite can declare its value itself', () => {
    const source = semanticTypesSource(init, [`defineParameterType({ name: 'ago', regexp: /x/, transformer: (v) => daysAgo(v) });`]);

    expect(source).toContain('  interface SemanticTypeNames {\n    ago: true;\n  }');
    expect(source).not.toContain('interface SemanticTypes {');
  });

  it('adds them to the generated file, after the actors', () => {
    expect(semanticTypesSource(init, [`defineParameterType({ name: 'sku', regexp: /x/ });`])).toContain('  interface SemanticTypes {\n    sku: string;\n  }');
  });
});

describe('semanticTypesDrift', () => {
  const generated = semanticTypesSource(init);

  it('reads back the types of the generated file', () => {
    expect(generatedTypeNames(generated)).toEqual(['customer', 'merchandiser', 'guest customer', 'visitor']);
  });

  it('says nothing when the file follows initSemantics', () => {
    expect(semanticTypesDrift(generated, ['customer', 'merchandiser', 'guest customer', 'visitor'])).toBeUndefined();
  });

  it('names the types added and those no longer declared', () => {
    expect(semanticTypesDrift(generated, ['customer', 'merchandiser', 'guest customer', 'manufacturer'])).toEqual({
      missing: ['manufacturer'],
      stale: ['visitor'],
    });
  });

});

describe('the types of an actor the library declares', () => {
  it('names a library actor by the library\'s own name, whatever init.ts imports it as', () => {
    const aliased = "import { Actors as Library, initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ actors: { visitor: Library.Anonymous } });\n";

    const source = semanticTypesSource(aliased);

    expect(source).toContain("import type { Actors as LibraryActors } from '@semantic-cucumber/cucumber';");
    expect(source).toContain('    visitor: InstanceType<typeof LibraryActors.Anonymous>;');
  });
});
