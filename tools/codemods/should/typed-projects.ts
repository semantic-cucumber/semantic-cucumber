import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export interface CheckedFile {
  readonly file: ts.SourceFile;
  readonly checker: ts.TypeChecker;
}

export class TypedProjects {
  private readonly programs = new Map<string, ts.Program>();

  checkedFile(fileName: string): CheckedFile | undefined {
    for (const configuration of configurationsAbove(path.dirname(path.resolve(fileName)))) {
      const program = this.programOf(configuration);
      const file = program.getSourceFile(path.resolve(fileName));
      if (file !== undefined) return { file, checker: program.getTypeChecker() };
    }
    return undefined;
  }

  private programOf(configuration: string): ts.Program {
    const known = this.programs.get(configuration);
    if (known !== undefined) return known;
    const parsedConfiguration = ts.getParsedCommandLineOfConfigFile(configuration, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined });
    const program = ts.createProgram({
      rootNames: parsedConfiguration?.fileNames ?? [],
      options: parsedConfiguration?.options ?? {},
      projectReferences: parsedConfiguration?.projectReferences,
    });
    this.programs.set(configuration, program);
    return program;
  }
}

function configurationsAbove(directory: string): string[] {
  const here = path.join(directory, 'tsconfig.json');
  const parent = path.dirname(directory);
  const above = parent === directory ? [] : configurationsAbove(parent);
  return fs.existsSync(here) ? [here, ...above] : above;
}
