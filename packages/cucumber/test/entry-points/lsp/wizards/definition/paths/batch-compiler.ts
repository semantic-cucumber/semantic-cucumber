import path from 'node:path';
import ts from 'typescript';

/** The cases compiled in one program: more of them share the project once more, and hold more memory. */
const CASES_PER_PROGRAM = 60;

type Texts = ReadonlyMap<string, string>;

interface Batch {
  readonly number: number;
  /** The files written alike by all the cases of the batch, in the place of those of the disk. */
  readonly inPlace: Texts;
  readonly copies: ReadonlyMap<string, CaseCopy>;
  readonly written: ReadonlyMap<number, Texts>;
}

/** The copy of a file as one case has it, and the file it stands for. */
interface CaseCopy {
  readonly caseNumber: number;
  readonly original: string;
  readonly text: string;
}

/**
 * Compiles many versions of a project in one program, rather than one program for each: every version, a case, gets its
 * own copy of the files it writes, and of those that stand between two of them, beside the originals. An import made by a
 * copy leads to the copies of the same case first.
 *
 * A file that extends types of others (`declare module`, `declare global`) does so for the whole program: two copies would
 * be mixed, and a case would take the types of another. Such a file is written in its place, with what it imports, and
 * only the cases that write it alike are compiled together. The errors are those of the files written, as `ProjectCompiler` tells
 * them, which compiles one version at a time.
 */
export class BatchCompiler {
  private readonly directory: string;
  private readonly config: ts.ParsedCommandLine;
  private readonly service: ts.LanguageService;
  private readonly resolutions = new Map<string, ts.ResolvedModuleWithFailedLookupLocations>();
  private readonly diskImports = new Map<string, readonly string[]>();
  private readonly created = new WeakMap<Texts, readonly string[]>();
  /** What the program holds over the disk, replaced by each batch: the program itself is kept, the project is read once. */
  private batch: Batch = { number: 0, inPlace: new Map(), copies: new Map(), written: new Map() };
  private casesSeen = 0;

  constructor(tsconfig: string) {
    this.directory = path.dirname(tsconfig);
    const config = ts.getParsedCommandLineOfConfigFile(tsconfig, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined });
    if (config === undefined) throw new Error(`No TypeScript configuration at ${tsconfig}`);
    this.config = config;
    this.service = ts.createLanguageService(this.host(), ts.createDocumentRegistry());
  }

  /** The errors of each case, in the order given. */
  errorsOfEach(cases: readonly ReadonlyMap<string, string>[]): string[][] {
    const groups = new Map<string, { readonly inPlace: Texts; readonly members: { readonly index: number; readonly written: Texts }[] }>();
    cases.forEach((texts, index) => {
      const written = new Map([...texts].filter(([file]) => /\.[cm]?ts$/.test(file)));
      const inPlace = this.extendingTypes(written);
      const key = JSON.stringify([...inPlace].sort(([first], [second]) => first.localeCompare(second)));
      const group = groups.get(key) ?? { inPlace, members: [] };
      groups.set(key, group);
      group.members.push({ index, written });
    });
    const errors: string[][] = cases.map(() => []);
    for (const { inPlace, members } of groups.values()) {
      for (let start = 0; start < members.length; start += CASES_PER_PROGRAM) {
        const together = members.slice(start, start + CASES_PER_PROGRAM);
        this.errorsTogether(
          inPlace,
          together.map(({ written }) => written),
        ).forEach((found, position) => (errors[together[position]!.index] = found));
      }
    }
    return errors;
  }

  private errorsTogether(inPlace: Texts, written: readonly Texts[]): string[][] {
    // A name is never used twice: TypeScript keeps where the imports of a file led as long as its name and text are the same.
    const numbered = written.map((texts) => ({ texts, caseNumber: (this.casesSeen += 1) }));
    const copies = new Map<string, CaseCopy>();
    for (const { texts, caseNumber } of numbered) {
      const copied = new Map([...texts].filter(([file]) => !inPlace.has(file)));
      for (const [original, text] of [...copied, ...this.filesBetween(texts, copied)]) copies.set(copyName(original, caseNumber), { caseNumber, original, text });
    }
    this.batch = { number: this.batch.number + 1, inPlace, copies, written: new Map(numbered.map(({ texts, caseNumber }) => [caseNumber, texts])) };
    return numbered.map(({ texts, caseNumber }) =>
      [...texts.keys()].flatMap((original) => {
        const copy = inPlace.has(original) ? original : copyName(original, caseNumber);
        return [...this.service.getSyntacticDiagnostics(copy), ...this.service.getSemanticDiagnostics(copy)].map(
          (diagnostic) => `${path.basename(original)}:${lineOf(diagnostic)}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ').replaceAll(copyMark(caseNumber), '')}`,
        );
      }),
    );
  }

  /** The written files that extend the types of others, with the written ones they import, however far. */
  private extendingTypes(written: Texts): Texts {
    const extending = [...written].filter(([, text]) => /^\s*declare\s+(global|module)\b/m.test(text)).map(([file]) => file);
    const reached = this.importsFrom(extending, written);
    return new Map([...written].filter(([file]) => reached.has(file)));
  }

  /** The files on disk between two copied ones, importing one and imported by another: left as they are, they would give the types of the disk. */
  private filesBetween(written: Texts, copied: Texts): Texts {
    const importsOf = this.importsFrom([...copied.keys()], written);
    const leading = new Set(copied.keys());
    for (let grown = true; grown; ) {
      grown = false;
      for (const [file, imports] of importsOf) {
        if (leading.has(file) || written.has(file) || !imports.some((imported) => leading.has(imported))) continue;
        leading.add(file);
        grown = true;
      }
    }
    return new Map([...leading].filter((file) => !copied.has(file)).map((file) => [file, ts.sys.readFile(file) ?? '']));
  }

  /** What each file imports, for those given and all they lead to. */
  private importsFrom(files: readonly string[], written: Texts): Map<string, readonly string[]> {
    const importsOf = new Map<string, readonly string[]>();
    const pending = [...files];
    while (pending.length > 0) {
      const file = pending.pop()!;
      if (importsOf.has(file)) continue;
      const text = written.get(file);
      const imports = text === undefined ? this.importsOnDisk(file) : this.importsIn(file, text, written);
      importsOf.set(file, imports);
      pending.push(...imports);
    }
    return importsOf;
  }

  private importsOnDisk(file: string): readonly string[] {
    const known = this.diskImports.get(file);
    if (known !== undefined) return known;
    const imports = this.importsIn(file, ts.sys.readFile(file) ?? '', new Map());
    this.diskImports.set(file, imports);
    return imports;
  }

  /** The files of the project a text imports, those of its dependencies left out. */
  private importsIn(file: string, text: string, written: Texts): readonly string[] {
    return ts.preProcessFile(text, true, true).importedFiles.flatMap(({ fileName }) => {
      const resolved = this.resolvedFrom(file, fileName, undefined, written).resolvedModule;
      return resolved === undefined || resolved.isExternalLibraryImport === true || /\.d\.[cm]?ts$/.test(resolved.resolvedFileName) ? [] : [resolved.resolvedFileName];
    });
  }

  /** What a module name leads to from a file, with the files of one case that the disk may not have. */
  private resolvedFrom(file: string, name: string, mode: ts.ResolutionMode, written: Texts): ts.ResolvedModuleWithFailedLookupLocations {
    const created = this.createdBy(written);
    const key = [path.dirname(file), name, mode ?? '', ...created].join('\0');
    const known = this.resolutions.get(key);
    if (known !== undefined) return known;
    const resolved = ts.resolveModuleName(
      name,
      file,
      this.config.options,
      {
        ...ts.sys,
        fileExists: (candidate) => created.includes(candidate) || ts.sys.fileExists(candidate),
        directoryExists: (directory) => ts.sys.directoryExists(directory) || created.some((candidate) => candidate.startsWith(`${directory}${path.sep}`)),
      },
      undefined,
      undefined,
      mode,
    );
    this.resolutions.set(key, resolved);
    return resolved;
  }

  private createdBy(written: Texts): readonly string[] {
    const known = this.created.get(written);
    if (known !== undefined) return known;
    const created = [...written.keys()].filter((file) => !ts.sys.fileExists(file)).sort();
    this.created.set(written, created);
    return created;
  }

  private host(): ts.LanguageServiceHost {
    const textOf = (file: string) => this.batch.copies.get(file)?.text ?? this.batch.inPlace.get(file) ?? ts.sys.readFile(file);
    return {
      getCompilationSettings: () => this.config.options,
      getScriptFileNames: () => [...new Set([...this.config.fileNames, ...this.batch.inPlace.keys(), ...this.batch.copies.keys()])],
      getScriptVersion: (file) => (this.batch.copies.has(file) || this.batch.inPlace.has(file) ? String(this.batch.number) : 'disk'),
      getScriptSnapshot: (file) => {
        const text = textOf(file);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
      },
      resolveModuleNameLiterals: (literals, containing, _redirected, options, source) => {
        const from = this.batch.copies.get(containing);
        const written = from === undefined ? this.batch.inPlace : this.batch.written.get(from.caseNumber)!;
        return literals.map((literal) => {
          const resolution = this.resolvedFrom(from?.original ?? containing, literal.text, ts.getModeForUsageLocation(source, literal, options), written);
          const resolved = resolution.resolvedModule;
          if (from === undefined || resolved === undefined) return resolution;
          const copy = copyName(resolved.resolvedFileName, from.caseNumber);
          return this.batch.copies.has(copy) ? { ...resolution, resolvedModule: { ...resolved, resolvedFileName: copy } } : resolution;
        });
      },
      getCurrentDirectory: () => this.directory,
      getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
      fileExists: (file) => this.batch.copies.has(file) || this.batch.inPlace.has(file) || ts.sys.fileExists(file),
      readFile: textOf,
      readDirectory: ts.sys.readDirectory,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
    };
  }
}

function copyMark(caseNumber: number): string {
  return `.case-${caseNumber}-copy`;
}

function copyName(file: string, caseNumber: number): string {
  return file.replace(/(\.[cm]?ts)$/, `${copyMark(caseNumber)}$1`);
}

function lineOf(diagnostic: ts.Diagnostic): number {
  if (diagnostic.file === undefined || diagnostic.start === undefined) return 0;
  return diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1;
}
