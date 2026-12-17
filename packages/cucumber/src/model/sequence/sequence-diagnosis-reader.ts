import fs from 'node:fs';
import path from 'node:path';
import { lastSequenceStartOf, type SequenceStart } from '@semantic-cucumber/sequence-format';
import { linesOfFile } from './file-lines';
import { loadRunConfig } from '../../configuration/project/run-config';
import {
  firstMissingStage,
  installCommandFor,
  raisedByCompose,
  instrumentedStartCommand,
  sequenceDeclarationLine,
  suggestedSequenceTrace,
  type SequenceDiagnosis,
} from './sequence-diagnosis';
import { packageManifest } from '../../support/package-manifest';

const OTEL_PACKAGE = '@semantic-cucumber/otel';
export const RUN_CONFIG_FILE = 'semantic-cucumber.json';

export interface SequenceDiagnosisSource {
  /** The folder the project is worked from: where its configuration and its trace are resolved. */
  readonly projectPath: string;
  readonly runFile: string;
}

/** The diagnosis of a project as its disk is now; read at each render, since a run or an edit changes it. */
export function readSequenceDiagnosis({ projectPath, runFile }: SequenceDiagnosisSource): SequenceDiagnosis {
  const declaredTrace = readDeclaredTrace(projectPath);
  // A run, or a trace, older than the configuration was not played with this declaration: left from before, it
  // would pass for the run's own.
  const declaredAt = modifiedAt(path.join(projectPath, RUN_CONFIG_FILE)) ?? 0;
  const since = (file: string): boolean => (modifiedAt(file) ?? -Infinity) >= declaredAt;
  const traceFile = declaredTrace === undefined ? undefined : path.resolve(projectPath, declaredTrace);
  const facts = {
    declaredTrace,
    packageFound: packageManifest(projectPath, OTEL_PACKAGE) !== undefined,
    runWritten: since(runFile),
    traceWritten: traceFile !== undefined && since(traceFile) && hasContent(traceFile),
    otherSdkStarted: traceFile !== undefined && since(traceFile) && lastStartOf(traceFile) === 'sdk-already-started',
  };
  return {
    stage: firstMissingStage(facts),
    packageFound: facts.packageFound,
    configFile: RUN_CONFIG_FILE,
    declarationLine: sequenceDeclarationLine(suggestedTraceOf({ projectPath, runFile })),
    installCommand: installCommandFor(takesLibraryFromYalc(projectPath)),
    startCommand: instrumentedStartCommand(readManifest(projectPath)?.scripts?.start),
    startedByCompose: raisedByCompose(readEnvironment(projectPath)),
  };
}

interface ProjectManifest {
  readonly scripts?: Readonly<Record<string, string>>;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

function takesLibraryFromYalc(projectPath: string): boolean {
  const manifest = readManifest(projectPath);
  const versions = Object.values({ ...manifest?.dependencies, ...manifest?.devDependencies });
  return versions.some((version) => version.startsWith('file:.yalc/')) || fs.existsSync(path.join(projectPath, 'yalc.lock'));
}

function readManifest(projectPath: string): ProjectManifest | undefined {
  try {
    return JSON.parse(fs.readFileSync(path.join(projectPath, 'package.json'), 'utf8')) as ProjectManifest;
  } catch {
    return undefined;
  }
}

/** The trace file a project is offered: in the folder its reports go to, relative to the project like the config's. */
export function suggestedTraceOf({ projectPath, runFile }: SequenceDiagnosisSource): string {
  return suggestedSequenceTrace(path.relative(projectPath, path.dirname(runFile)) || '.');
}

function readEnvironment(projectPath: string): { readonly up?: string; readonly start?: string } | undefined {
  try {
    return loadRunConfig(projectPath).env;
  } catch {
    return undefined;
  }
}

/**
 * The trace a run's scenarios are joined to: the formatter's `trace` option, else the project's declaration. A
 * suite run by `cucumber-js` without `semantic-cucumber run` still gets its sequences, as the diagnosis promises.
 */
export function traceToJoin(given: string | undefined, projectPath: string): string | undefined {
  return given ?? readDeclaredTrace(projectPath);
}

function readDeclaredTrace(projectPath: string): string | undefined {
  try {
    return loadRunConfig(projectPath).sequenceTrace;
  } catch {
    // A configuration that does not parse is reported where it is used; the diagnosis only reads.
    return undefined;
  }
}

function modifiedAt(file: string): number | undefined {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return undefined;
  }
}

function lastStartOf(file: string): SequenceStart | undefined {
  try {
    return lastSequenceStartOf(linesOfFile(file));
  } catch {
    return undefined;
  }
}

function hasContent(file: string): boolean {
  try {
    return fs.statSync(file).size > 0;
  } catch {
    return false;
  }
}
