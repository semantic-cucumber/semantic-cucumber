import type { MessageKey, Translate } from '../../../../i18n';
import type { Diagnosis, NodeOrigin, RunStep } from './run-failure';

/** A process listening on a port, as the system names it. */
export interface PortHolder {
  readonly pid: number;
  readonly command: string;
}

export interface FailureEvidence {
  readonly step: RunStep;
  /** The failure's message and the end of its log, read together: a signature may be in either. */
  readonly text: string;
  readonly nodeFrom: NodeOrigin;
  /** The `node` the commands found, when the log does not say it. */
  readonly node?: string;
  readonly health?: { readonly url: string; readonly seconds: number };
  readonly portHolder?: (port: number) => PortHolder | undefined;
}

type Recognise = (evidence: FailureEvidence, translate: Translate<MessageKey>) => Diagnosis | undefined;

const NODE_REQUIREMENTS: readonly { readonly required: RegExp; readonly current?: RegExp }[] = [
  // Angular CLI: « Node.js version v22.14.0 detected. The Angular CLI requires a minimum Node.js version of v22.22.3 or v24.15.0. »
  { required: /requires a minimum Node\.js version of (.+?)\.?\s*$/m, current: /Node\.js version (v[\d.]+) detected/ },
  // npm with engine-strict: « Required: {"node":">=22"} Actual: {"npm":"10.9.2","node":"v20.11.0"} »
  { required: /EBADENGINE[\s\S]*?Required: \{[^}]*"node":"([^"]+)"/, current: /Actual: \{[^}]*"node":"(v?[\d.]+)"/ },
  // yarn: « The engine "node" is incompatible with this module. Expected version ">=22". Got "20.11.0" »
  { required: /The engine "node" is incompatible[^\n]*Expected version "([^"]+)"/, current: /Got "(v?[\d.]+)"/ },
];

const nodeVersion: Recognise = (evidence, translate) => {
  for (const { required, current } of NODE_REQUIREMENTS) {
    const asked = required.exec(evidence.text)?.[1];
    if (asked === undefined) continue;
    const running = (current === undefined ? undefined : current.exec(evidence.text)?.[1]) ?? evidence.node ?? '?';
    const fromServer = evidence.nodeFrom === 'server';
    return {
      cause: translate('run.diagnosis.nodeVersion', { current: running, required: asked }),
      action: translate(fromServer ? 'run.diagnosis.nodeVersion.server' : 'run.diagnosis.nodeVersion.terminal'),
      command: fromServer ? 'nvm use && npx semantic-cucumber server stop' : 'nvm use',
    };
  }
  return undefined;
};

const nativeModule: Recognise = (evidence, translate) =>
  /NODE_MODULE_VERSION/.test(evidence.text)
    ? { cause: translate('run.diagnosis.nativeModule'), action: translate('run.diagnosis.nativeModule.action'), command: 'npm rebuild' }
    : undefined;

const outOfMemory: Recognise = (evidence, translate) =>
  /JavaScript heap out of memory/.test(evidence.text)
    ? { cause: translate('run.diagnosis.outOfMemory'), action: translate('run.diagnosis.outOfMemory.action'), command: 'export NODE_OPTIONS=--max-old-space-size=8192' }
    : undefined;

const dockerStopped: Recognise = (evidence, translate) =>
  /Cannot connect to the Docker daemon|Is the docker daemon running\?/.test(evidence.text)
    ? { cause: translate('run.diagnosis.dockerStopped'), action: translate('run.diagnosis.dockerStopped.action') }
    : undefined;

// Checked before a port in use: Docker says both, and its own words name the container's case.
const portAllocated: Recognise = (evidence, translate) => {
  if (!/port is already allocated/.test(evidence.text)) return undefined;
  const port = /Bind for [^\s]*:(\d+) failed/.exec(evidence.text)?.[1];
  return port === undefined
    ? { cause: translate('run.diagnosis.portAllocatedUnknown'), action: translate('run.diagnosis.portAllocated.action'), command: 'docker ps' }
    : { cause: translate('run.diagnosis.portAllocated', { port }), action: translate('run.diagnosis.portAllocated.action'), command: `docker ps --filter publish=${port}` };
};

const portInUse: Recognise = (evidence, translate) => {
  const port =
    /EADDRINUSE[^\n]*?:(\d+)\b/.exec(evidence.text)?.[1] ??
    // Node's error object, when the tail cut the message above it: « code: 'EADDRINUSE', … port: 4201 »
    /code: 'EADDRINUSE'[\s\S]*?port: (\d+)/.exec(evidence.text)?.[1] ??
    /Port (\d+) is already in use/i.exec(evidence.text)?.[1];
  if (port === undefined) return undefined;
  const holder = evidence.portHolder?.(Number(port));
  const action = translate('run.diagnosis.portInUse.action');
  return holder === undefined
    ? { cause: translate('run.diagnosis.portInUse', { port }), action, command: `lsof -nP -iTCP:${port} -sTCP:LISTEN` }
    : { cause: translate('run.diagnosis.portInUseBy', { port, command: holder.command, pid: String(holder.pid) }), action, command: `kill ${holder.pid}` };
};

const imageDenied: Recognise = (evidence, translate) => {
  if (!/pull access denied|failed to authorize|unauthorized: |denied: requested access/.test(evidence.text)) return undefined;
  const registry = /https:\/\/([^/\s"?]+)\//.exec(evidence.text)?.[1];
  return {
    cause: translate('run.diagnosis.imageDenied'),
    action: translate('run.diagnosis.imageDenied.action'),
    command: registry === undefined ? 'docker login' : `docker login ${registry}`,
  };
};

// « src/app/x.ts:12:5 » (Angular, tsc --pretty) or « src/app/x.ts(12,5) » (tsc).
const SOURCE_LOCATION = /((?:[\w@.-]+\/)*[\w@.-]+\.(?:ts|tsx|js|mjs|html|scss|css))(?::(\d+)|\((\d+),\d+\))/;

const compileError: Recognise = (evidence, translate) => {
  if (!/error TS\d+|ERROR in |\[ERROR\] TS\d+|\[ERROR\] NG\d+/.test(evidence.text)) return undefined;
  const location = SOURCE_LOCATION.exec(evidence.text);
  const where = location === null ? undefined : `${location[1]}:${location[2] ?? location[3]}`;
  return {
    // Cucumber compiles the steps and the semantics as it loads them: by then the application is up and answering.
    cause: translate(evidence.step === 'cucumber' ? 'run.diagnosis.testsCompileError' : 'run.diagnosis.compileError'),
    action: where === undefined ? translate('run.diagnosis.compileError.action') : translate('run.diagnosis.compileError.at', { location: where }),
  };
};

// Node quotes what it could not resolve: a package name means an install is missing, a path means an import is wrong.
const NOT_FOUND = /Cannot find (?:module|package) '([^']+)'(?: imported from (\S+))?/;
const PATH_SPECIFIER = /^(?:\.{1,2}\/|\/|[A-Za-z]:[\\/]|file:)/;

const missingFile: Recognise = (evidence, translate) => {
  const [, file, importer] = NOT_FOUND.exec(evidence.text) ?? [];
  if (file === undefined || !PATH_SPECIFIER.test(file)) return undefined;
  return {
    cause: translate('run.diagnosis.missingFile', { file }),
    action: importer === undefined ? translate('run.diagnosis.missingFile.action') : translate('run.diagnosis.missingFile.from', { importer }),
  };
};

const missingDependencies: Recognise = (evidence, translate) =>
  /Cannot find module|ERR_MODULE_NOT_FOUND/.test(evidence.text)
    ? { cause: translate('run.diagnosis.missingDependencies'), action: translate('run.diagnosis.missingDependencies.action'), command: 'npm ci' }
    : undefined;

// « sh: ng: command not found » (bash, macOS), « sh: 1: ng: not found » (dash), « bash: line 3: ng: command not found ».
const SHELL_NOT_FOUND = /(?:^|\n)\s*(?:\S*\/)?(?:sh|bash|dash|ash): (?:line \d+: |\d+: )?([^\s:]+): (?:command )?not found/;
const ZSH_NOT_FOUND = /(?:^|\n)\s*zsh: command not found: (\S+)/;

/**
 * A shell names the command it did not find, and cannot tell a tool of the project from one of the system: both are
 * said, and no command is offered — `npm ci` brings back `ng`, never `nc`. A line that only holds « not found » is
 * the application's own, and no case known here.
 */
const missingCommand: Recognise = (evidence, translate) => {
  const command = SHELL_NOT_FOUND.exec(evidence.text)?.[1] ?? ZSH_NOT_FOUND.exec(evidence.text)?.[1];
  return command === undefined ? undefined : { cause: translate('run.diagnosis.missingCommand', { command }), action: translate('run.diagnosis.missingCommand.action') };
};

// Last: an application that never answered may still have said why — a compile error keeps `ng serve` running.
const healthTimeout: Recognise = (evidence, translate) => {
  if (evidence.step !== 'health' || evidence.health === undefined) return undefined;
  const { url, seconds } = evidence.health;
  const status = /\(last answer: (\d+)\)/.exec(evidence.text)?.[1];
  return status === undefined
    ? { cause: translate('run.diagnosis.healthTimeout', { url, seconds }), action: translate('run.diagnosis.healthTimeout.action') }
    : { cause: translate('run.diagnosis.healthRefused', { url, status, seconds }), action: translate('run.diagnosis.healthRefused.action', { url }) };
};

const CATALOGUE: readonly Recognise[] = [nodeVersion, nativeModule, outOfMemory, dockerStopped, portAllocated, portInUse, imageDenied, compileError, missingFile, missingDependencies, missingCommand, healthTimeout];

/**
 * The likely cause of a run that stopped before its scenarios, recognised among the usual ones. An unknown
 * case is not guessed at: nothing, and the log's end says the rest. Each case comes from a real log that showed it.
 */
export function diagnoseRunFailure(evidence: FailureEvidence, translate: Translate<MessageKey>): Diagnosis | undefined {
  for (const recognise of CATALOGUE) {
    const diagnosis = recognise(evidence, translate);
    if (diagnosis !== undefined) return diagnosis;
  }
  return undefined;
}
