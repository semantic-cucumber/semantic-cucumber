import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { check } from '../../../../../../src/model/check';
import { diskSources, editorSources } from '../../../../../../src/analysis/sources/project-sources';
import { EditorProject } from '../../../../../../src/entry-points/lsp/workspace/editor-project';
import type { WizardFile } from '../../../../../../src/entry-points/lsp/protocol';

/** The files a finished path writes, by their path on disk. */
export function writtenTexts(files: readonly WizardFile[]): Map<string, string> {
  return new Map(files.map((file) => [fileURLToPath(file.uri), file.after]));
}

/** The project analysed again as if the files were written. */
export function projectWith(project: EditorProject, written: ReadonlyMap<string, string>): EditorProject {
  const sources = editorSources(diskSources, written);
  return new EditorProject(project.root, project.displayRoot, check({ root: project.root, sources }), sources);
}

/** An LSP `WorkspaceEdit` applied to the files as they are now: what the editor would hold once it is applied. */
export function appliedEdit(edit: unknown, textOf: (file: string) => string | undefined): Map<string, string> {
  const shaped = edit as {
    changes?: Record<string, readonly TextEditShape[]>;
    documentChanges?: readonly ({ kind: 'create'; uri: string } | { textDocument: { uri: string }; edits: readonly TextEditShape[] })[];
  };
  const result = new Map<string, string>();
  const apply = (uri: string, edits: readonly TextEditShape[]) => {
    const file = fileURLToPath(uri);
    result.set(file, editedText(result.get(file) ?? textOf(file) ?? '', edits));
  };
  for (const [uri, edits] of Object.entries(shaped.changes ?? {})) apply(uri, edits);
  for (const change of shaped.documentChanges ?? []) {
    if ('kind' in change) result.set(fileURLToPath(change.uri), '');
    else apply(change.textDocument.uri, change.edits);
  }
  return result;
}

interface TextEditShape {
  readonly range: {
    readonly start: { line: number; character: number };
    readonly end: { line: number; character: number };
  };
  readonly newText: string;
}

function editedText(text: string, edits: readonly TextEditShape[]): string {
  const offsetOf = (position: { line: number; character: number }) => {
    const lines = text.split('\n');
    return lines.slice(0, position.line).reduce((total, line) => total + line.length + 1, 0) + position.character;
  };
  const sorted = [...edits].sort((first, second) => offsetOf(second.range.start) - offsetOf(first.range.start));
  return sorted.reduce((current, edit) => current.slice(0, offsetOf(edit.range.start)) + edit.newText + current.slice(offsetOf(edit.range.end)), text);
}

/** A TypeScript program of a project, kept between checks: each check lays the files written over the disk. */
export class ProjectCompiler {
  private readonly overlay = new Map<string, string>();
  private readonly versions = new Map<string, number>();
  private readonly options: ts.CompilerOptions;
  private readonly rootFiles: string[];
  private readonly service: ts.LanguageService;
  private readonly directory: string;

  constructor(tsconfig: string) {
    this.directory = path.dirname(tsconfig);
    const config = ts.getParsedCommandLineOfConfigFile(tsconfig, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined });
    if (config === undefined) throw new Error(`No TypeScript configuration at ${tsconfig}`);
    this.options = config.options;
    this.rootFiles = config.fileNames;
    this.service = ts.createLanguageService(this.host(), ts.createDocumentRegistry());
  }

  /** The errors in the files written, the others of the project read from the disk. */
  errorsWith(written: ReadonlyMap<string, string>): string[] {
    const typescript = [...written.keys()].filter((file) => /\.[cm]?ts$/.test(file));
    for (const file of new Set([...this.overlay.keys(), ...typescript])) this.versions.set(file, (this.versions.get(file) ?? 0) + 1);
    this.overlay.clear();
    for (const file of typescript) this.overlay.set(file, written.get(file)!);
    return typescript.flatMap((file) =>
      [...this.service.getSyntacticDiagnostics(file), ...this.service.getSemanticDiagnostics(file)].map(
        (diagnostic) => `${path.basename(file)}:${lineOf(diagnostic)}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`,
      ),
    );
  }

  private host(): ts.LanguageServiceHost {
    return {
      getCompilationSettings: () => this.options,
      getScriptFileNames: () => [...new Set([...this.rootFiles, ...this.overlay.keys()])],
      getScriptVersion: (file) => String(this.versions.get(file) ?? 0),
      getScriptSnapshot: (file) => {
        const text = this.overlay.get(file) ?? (ts.sys.fileExists(file) ? ts.sys.readFile(file) : undefined);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
      },
      getCurrentDirectory: () => this.directory,
      getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
      fileExists: (file) => this.overlay.has(file) || ts.sys.fileExists(file),
      readFile: (file) => this.overlay.get(file) ?? ts.sys.readFile(file),
      readDirectory: ts.sys.readDirectory,
      directoryExists: (directory) => ts.sys.directoryExists(directory) || [...this.overlay.keys()].some((file) => file.startsWith(`${directory}${path.sep}`)),
      getDirectories: ts.sys.getDirectories,
    };
  }
}

function lineOf(diagnostic: ts.Diagnostic): number {
  if (diagnostic.file === undefined || diagnostic.start === undefined) return 0;
  return diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1;
}
