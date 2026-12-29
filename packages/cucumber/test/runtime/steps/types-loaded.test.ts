import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { PACKAGE_ROOT } from '../../package-paths';

const source = path.join(PACKAGE_ROOT, 'src');

/** The errors a step file gets in an editor, with or without the generated types loaded. */
function errorsOf(steps: string, generated?: string): string[] {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'types-loaded-'));
  const files = [path.join(directory, 'steps.ts')];
  fs.writeFileSync(files[0] ?? '', steps.replaceAll('LIB', path.join(source, 'index')));
  if (generated !== undefined) {
    files.push(path.join(directory, 'generated.ts'));
    fs.writeFileSync(files[1] ?? '', generated.replaceAll('SLOTS', path.join(PACKAGE_ROOT, 'src/runtime/steps/named-slots')));
  }
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  });
  return ts
    .getPreEmitDiagnostics(program)
    .filter((diagnostic) => diagnostic.file?.fileName === files[0])
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
}

const STEP = `import { When } from 'LIB';\nWhen.ActorPerforms('{customer} opens the warehouse', ({ customer }) => customer);\n`;
const GENERATED = `import { Actor } from '${path.join(PACKAGE_ROOT, 'src/runtime/actors/actor')}';
declare module 'SLOTS' {
  interface SemanticActors { customer: Actor }
  interface SemanticTypesLoaded { loaded: true }
}
export {};
`;

describe('an actor placeholder in the editor', () => {
  it('says to load the generated types when the compilation left them out', () => {
    const errors = errorsOf(STEP);

    expect(errors.join('\n')).toContain('"semantic types not loaded: semantic-cucumber check writes them and names the command that loads semantics/**/!(*.test).ts with the steps": "customer"');
    expect(errors.join('\n')).not.toContain('no type named');
  });

  // The error on what the step does with the actor named `unknown`, and sent the tester after the actor.
  it('names the cause on what the step does with the actor, too, rather than an unknown type', () => {
    const errors = errorsOf(STEP.replace('({ customer }) => customer', '({ customer }) => customer.performs'));
    const onTheActor = errors.filter((error) => error.includes("Property 'performs' does not exist"));

    expect(onTheActor).toHaveLength(1);
    expect(onTheActor[0]).toContain(
      '"semantic types not loaded: semantic-cucumber check writes them and names the command that loads semantics/**/!(*.test).ts with the steps": "customer"',
    );
    expect(onTheActor[0]).not.toContain("type 'unknown'");
  });

  it('is typed once the generated types are loaded', () => {
    expect(errorsOf(STEP, GENERATED)).toEqual([]);
  });

  it('names the unknown type when the generated types are loaded', () => {
    const errors = errorsOf(STEP.replace('{customer}', '{custmer}').replace('({ customer }) => customer', '() => 0'), GENERATED);

    expect(errors.join('\n')).toContain('no type named (a typo, or one declared since: run semantic-cucumber check)');
  });
});

describe('the other names the generated types declare', () => {
  const declaring = (declaration: string): string => `declare module 'SLOTS' {\n  ${declaration}\n  interface SemanticTypesLoaded { loaded: true }\n}\nexport {};\n`;
  const weighing = (use: string): string => `When.ActorPerforms('the cart weighs {weight}', ({ weight }) => ${use});`;

  it('give a placeholder of a type of the suite the value its transformer returns', () => {
    const steps = [`import { When } from 'LIB';`, weighing('weight.grams.toFixed(1)'), weighing('weight.ounces')].join('\n');

    expect(errorsOf(steps, declaring('interface SemanticTypes { weight: { grams: number } }'))).toEqual(["Property 'ounces' does not exist on type '{ grams: number; }'."]);
  }, 30_000);

  it('let a phrase name a type whose value is unknown, which the step has to check', () => {
    const steps = [`import { When } from 'LIB';`, weighing('typeof weight'), weighing('weight.grams')].join('\n');

    expect(errorsOf(steps, declaring('interface SemanticTypeNames { weight: true }'))).toEqual(["'weight' is of type 'unknown'."]);
  }, 30_000);

  it('refuse an event shaped by a message factory no channel declares', () => {
    const shapedBy = (factory: string): string => `Messages.create({ topic: 'orders', name: 'OrderPlaced', factory: '${factory}' });`;
    const steps = [`import { Messages } from 'LIB';`, shapedBy('envelope'), shapedBy('avro')].join('\n');

    expect(errorsOf(steps, declaring('interface SemanticMessageFactories { envelope: true }'))).toEqual([expect.stringContaining('\'"avro"\' is not assignable to type \'"envelope"\'')]);
  }, 30_000);
});
