import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const packages = path.resolve(import.meta.dirname, '../../packages');

function publishedPackages(): string[] {
  return fs.readdirSync(packages).filter((name) => {
    const manifest = path.join(packages, name, 'package.json');
    return fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).private !== true;
  });
}

function declarationFiles(name: string): string[] {
  const dist = path.join(packages, name, 'dist');
  return fs
    .readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.d\.c?ts$/.test(file))
    .map((file) => path.join(dist, file));
}

// A project with `skipLibCheck: false` compiles what it receives: a name the build stripped or never wrote fails there.
function errorsInOwnDeclarations(declarations: string[], own: string): string[] {
  const program = ts.createProgram(declarations, {
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: ['node'],
  });
  return ts
    .getPreEmitDiagnostics(program)
    .filter((diagnostic) => diagnostic.file === undefined || diagnostic.file.fileName.startsWith(own))
    .map((diagnostic) => `${path.basename(diagnostic.file?.fileName ?? 'compiler')}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`);
}

// A compile with `noEmit` never asks TypeScript to write an inferred type down: only the emit of a declaration does.
const CONSUMER_OPTIONS: ts.CompilerOptions = {
  strict: true,
  declaration: true,
  emitDeclarationOnly: true,
  outDir: 'unwritten',
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  types: ['node'],
};

// The declaration bundler drops `type` from a re-export: a name declared as a value then compiles and is undefined at run.
function exportsDisagreeingWithRun(declaration: string): string[] {
  const program = ts.createProgram([declaration], CONSUMER_OPTIONS);
  const checker = program.getTypeChecker();
  const entry = checker.getSymbolAtLocation(program.getSourceFile(declaration)!)!;
  const runtime = createRequire(declaration)(declaration.replace(/\.d\.cts$/, '.cjs')) as Record<string, unknown>;
  return checker
    .getExportsOfModule(entry)
    .filter((exported) => {
      const target = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      const typeOnly = exported.declarations?.some(ts.isTypeOnlyImportOrExportDeclaration) === true;
      const existsAtRun = exported.getName() in runtime;
      return typeOnly ? existsAtRun : Boolean(target.flags & ts.SymbolFlags.Value) && !existsAtRun;
    })
    .map((exported) => exported.getName());
}

describe('the values a project can name', () => {
  it.each(publishedPackages().flatMap((name) => declarationFiles(name).filter((file) => file.endsWith('.d.cts') && fs.existsSync(file.replace(/\.d\.cts$/, '.cjs')))))('exist at run time exactly when declared as values, in %s', { timeout: 60_000 }, (declaration) => {
    expect(exportsDisagreeingWithRun(declaration)).toEqual([]);
  });
});

describe('the declarations a project receives', () => {
  it.each(publishedPackages())('compile with skipLibCheck off, in %s', { timeout: 60_000 }, (name) => {
    const declarations = declarationFiles(name);
    expect(declarations).not.toEqual([]);
    expect(errorsInOwnDeclarations(declarations, path.join(packages, name, 'dist') + path.sep)).toEqual([]);
  });
});

const project = path.resolve(import.meta.dirname, '../../examples/technical-bench/test');

// The consumer is held in memory: it stands in a project, so that its imports resolve as that project's do.
function programOf(consumer: string, source: string): ts.Program {
  const host = ts.createCompilerHost(CONSUMER_OPTIONS);
  const fromDisk = host.getSourceFile.bind(host);
  host.getSourceFile = (file, version, ...rest) => (file === consumer ? ts.createSourceFile(file, source, version, true) : fromDisk(file, version, ...rest));
  host.fileExists = (file) => file === consumer || ts.sys.fileExists(file);
  return ts.createProgram([consumer], CONSUMER_OPTIONS, host);
}

function declarationEmitErrors(consumer: string, source = fs.readFileSync(consumer, 'utf8')): string[] {
  const program = programOf(consumer, source);
  return program
    .emit(program.getSourceFile(consumer), () => undefined)
    .diagnostics.map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '));
}

const IMPORT_ADAPTERS = "import { Adapters } from '@semantic-cucumber/system/adapters';\n";

// One exported function per member of every type of the namespace: its return type is the one a project would infer.
function probesOfEveryAdaptersMember(consumer: string): string[] {
  const program = programOf(consumer, IMPORT_ADAPTERS);
  const checker = program.getTypeChecker();
  const [imported] = program.getSourceFile(consumer)!.statements as unknown as [ts.ImportDeclaration];
  const [specifier] = (imported.importClause!.namedBindings as ts.NamedImports).elements;
  const adapters = checker.getAliasedSymbol(checker.getSymbolAtLocation(specifier!.name)!);
  return checker
    .getExportsOfModule(adapters)
    .filter((type) => type.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias))
    .flatMap((type) => {
      const name = type.getName();
      const members = checker.getDeclaredTypeOfSymbol(type).getProperties();
      const whole = `export const whole${name} = (value: Adapters.${name}) => value;`;
      return [whole, ...members.map((member) => `export const ${name}_${member.getName()} = (value: Adapters.${name}) => value['${member.getName()}'];`)];
    });
}

describe('a project compiling with declaration on', () => {
  it('can write down every type it infers from the values of the Adapters namespace', { timeout: 60_000 }, () => {
    expect(declarationEmitErrors(path.join(project, 'published-types.types.ts'))).toEqual([]);
  });

  it('can write down every type it infers from a member of an Adapters type', { timeout: 60_000 }, () => {
    const consumer = path.join(project, 'every-adapters-member.ts');
    const probes = probesOfEveryAdaptersMember(consumer);

    expect(probes).toContain("export const BrowserClient_replay = (value: Adapters.BrowserClient) => value['replay'];");
    expect(declarationEmitErrors(consumer, IMPORT_ADAPTERS + probes.join('\n'))).toEqual([]);
  });
});

const ANNOTATING_PROJECT = `
import { Actors, type HumanActor, type Instant } from '@semantic-cucumber/cucumber';
export class Customer extends Actors.Human {}
export const remember = (actor: HumanActor, at: Instant): [HumanActor, Instant] => [actor, at];
export const customer: HumanActor = new Customer('Alice', 'customer');
// @ts-expect-error there is no such value at run time: a project extends Actors.Human
export class Direct extends HumanActor {}
`;

// The same project on a front, whose person comes from the entry of the front.
const ANNOTATING_FRONT = ANNOTATING_PROJECT.replace("import { Actors, type HumanActor, type Instant } from '@semantic-cucumber/cucumber';", "import { Actors, type HumanActor } from '@semantic-cucumber/cucumber/front';\nimport type { Instant } from '@semantic-cucumber/cucumber';");

describe('a class the package keeps to itself', () => {
  it.each([
    ['a back', ANNOTATING_PROJECT],
    ['a front', ANNOTATING_FRONT],
  ])('annotates and is extended through Actors, never used as a value, in %s', { timeout: 60_000 }, (_suite, source) => {
    const consumer = path.join(project, 'annotating-project.ts');
    const errors = ts.getPreEmitDiagnostics(programOf(consumer, source)).filter((diagnostic) => diagnostic.file?.fileName === consumer);

    expect(source).toContain('type HumanActor');
    expect(errors.map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '))).toEqual([]);
    expect(declarationEmitErrors(consumer, source)).toEqual([]);
  });
});
