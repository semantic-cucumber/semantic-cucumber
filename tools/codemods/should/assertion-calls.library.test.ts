import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { rewrittenAssertions } from './assertion-calls';
import { programWith } from './program-with';

const LIBRARY = path.resolve(__dirname, '../../../packages/cucumber');
const PROBE = path.join(LIBRARY, 'src/codemod-probe');
const STEPS = path.join(PROBE, 'steps.ts');

// The library no longer has Asserts: the projects this rule serves still call it, as declared here.
const FORMER_ASSERTS = path.join(PROBE, 'former-asserts.ts');
const FORMER_ASSERTS_DECLARATION = `export declare const Asserts: {
  contains(observed: unknown, expected: unknown): void;
  exactly(observed: unknown, expected: unknown): void;
  every(observed: unknown, expected: unknown): void;
  count(observed: unknown, expected: number, options?: { where?: object }): void;
  present(observed: unknown): void;
  absent(observed: unknown): void;
  flipped(observed: unknown, expectation: { where?: object; from: object; to: object }): void;
};
`;

const STEPS_WITH_ASSERTS = `import { Asserts } from './former-asserts';
import type { Observed, ObservedCollection } from '../runtime/observed-values/observed-types';

type OrderRow = { sku: string; quantity: number; status: string };
declare const Then: {
  Fact(phrase: string): {
    createdIn(check: (created: ObservedCollection<OrderRow>) => void): void;
    updatedIn(check: (updated: ObservedCollection<{ before: OrderRow; after: OrderRow }>) => void): void;
    shown(check: (cart: Observed<OrderRow>) => void): void;
  };
};

Then.Fact('contains').createdIn((created) => Asserts.contains(created, { sku: 'MUG-01' }));
Then.Fact('exactly').createdIn((created) => Asserts.exactly(created, [{ sku: 'MUG-01' }]));
Then.Fact('every').createdIn((created) => Asserts.every(created, { status: 'paid' }));
Then.Fact('count').createdIn((created) => Asserts.count(created, 2));
Then.Fact('count where').createdIn((created) => Asserts.count(created, 1, { where: { sku: 'MUG-01' } }));
Then.Fact('present').createdIn((created) => Asserts.present(created));
Then.Fact('absent').createdIn((created) => Asserts.absent(created));
Then.Fact('flipped').updatedIn((updated) => Asserts.flipped(updated, { where: { sku: 'MUG-01' }, from: { status: 'pending' }, to: { status: 'paid' } }));
Then.Fact('one object').shown((cart) => Asserts.contains(cart, { sku: 'MUG-01' }));
`;

function compiled(steps: string): { readonly program: ts.Program; readonly diagnostics: readonly string[] } {
  const configuration = ts.getParsedCommandLineOfConfigFile(path.join(LIBRARY, 'tsconfig.json'), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined })!;
  const files = new Map([
    [FORMER_ASSERTS, FORMER_ASSERTS_DECLARATION],
    [STEPS, steps],
  ]);
  const program = programWith(files, { ...configuration.options, noEmit: true });
  const file = program.getSourceFile(STEPS)!;
  const diagnostics = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)];
  return { program, diagnostics: diagnostics.map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')) };
}

describe('the rewrite of each assertion, against the types of what the library observes', () => {
  it('writes a check of every verb the observed values carry, and the steps still compile', () => {
    const before = compiled(STEPS_WITH_ASSERTS);
    expect(before.diagnostics).toEqual([]);

    const file = rewrittenAssertions(before.program.getSourceFile(STEPS)!, before.program.getTypeChecker());

    expect(file.reports).toEqual([]);
    expect(file.rewrites.map((rewrite) => rewrite.verb)).toEqual(['contain', 'containExactly', 'allMatch', 'haveCount', 'haveCount', 'haveAtLeast', 'beEmpty', 'contain', 'match']);
    expect(file.source).not.toContain('Asserts');
    expect(compiled(file.source).diagnostics).toEqual([]);
  });
});
