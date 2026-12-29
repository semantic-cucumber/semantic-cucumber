import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');
const consumer = path.join(root, 'tools/built-types/infra-wiring.consumer.ts');

// The published types drop the wiring the library reads: only the sources can tell that both builders still provide it.
const SOURCE = `
import type { Infra } from '../../packages/cucumber/src/runtime/systems/infra';
import { back } from '../../packages/system/src/drivers/back';
import { front } from '../../packages/system/src/drivers/front';

export const wiredBack: Infra = back();
export const wiredFront: Infra = front({ baseUrl: 'http://localhost:4200' });
`;

const OPTIONS: ts.CompilerOptions = {
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
};

function errorsOfTheConsumer(): string[] {
  const host = ts.createCompilerHost(OPTIONS);
  const fromDisk = host.getSourceFile.bind(host);
  host.getSourceFile = (file, version, ...rest) => (file === consumer ? ts.createSourceFile(file, SOURCE, version, true) : fromDisk(file, version, ...rest));
  host.fileExists = (file) => file === consumer || ts.sys.fileExists(file);
  const program = ts.createProgram([consumer], OPTIONS, host);
  return program.getSemanticDiagnostics(program.getSourceFile(consumer)).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '));
}

describe('the wiring back() and front() build', () => {
  it('fits what initSemantics reads', { timeout: 120_000 }, () => {
    expect(errorsOfTheConsumer()).toEqual([]);
  });
});
