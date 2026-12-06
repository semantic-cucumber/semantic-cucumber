/** What the machine says of the way to a sequence diagram: the facts the diagnosis reads. */
export interface SequenceFacts {
  /** The `sequenceTrace` of `semantic-cucumber.json`, when declared. */
  readonly declaredTrace: string | undefined;
  /** Whether the instrumentation package is installed from the project's folder. */
  readonly packageFound: boolean;
  readonly runWritten: boolean;
  /** The trace file exists and holds something. */
  readonly traceWritten: boolean;
  /** The trace says the instrumentation did not start: another OpenTelemetry SDK held the service's process. */
  readonly otherSdkStarted: boolean;
}

/**
 * The first step that is missing; `untraced` is the last one, where nothing is left to fix. `other-sdk` is no step
 * the reader missed: the service is instrumented, and its own SDK keeps the library's out.
 */
export type SequenceStage = 'declare' | 'run' | 'instrument' | 'other-sdk' | 'untraced';

export interface SequenceDiagnosis {
  readonly stage: SequenceStage;
  /** Not a condition: the service under test may live in another repository, so the report only hints. */
  readonly packageFound: boolean;
  /** The file the declaration goes to, which is versioned, from the project root. */
  readonly configFile: string;
  /** The line to add to it. */
  readonly declarationLine: string;
  /** How this project gets the instrumentation package: by yalc while it takes the library from yalc. */
  readonly installCommand: string;
  /** The project's own start command with the instrumentation loaded first, when it can be read. */
  readonly startCommand: string;
  /** Its environment is raised by Docker Compose: the start command and the variable then go in docker-compose.yml. */
  readonly startedByCompose: boolean;
}

export function raisedByCompose(env: { readonly up?: string; readonly start?: string } | undefined): boolean {
  return /docker[ -]compose/.test(`${env?.up ?? ''} ${env?.start ?? ''}`);
}

const OTEL_REGISTER = '@semantic-cucumber/otel/register';

// The library is not on npm yet: a project fed by yalc would get a 404 from npm install.
export function installCommandFor(viaYalc: boolean): string {
  return viaYalc ? 'npx yalc add --dev @semantic-cucumber/otel && npm install' : 'npm install --save-dev @semantic-cucumber/otel';
}

/** `node dist/server.js` becomes `node --import …/register dist/server.js`; another start command is left to the reader. */
export function instrumentedStartCommand(startScript: string | undefined): string {
  const direct = /^node\s+(.+)$/.exec(startScript?.trim() ?? '');
  return `node --import ${OTEL_REGISTER} ${direct?.[1] ?? '<entry point>'}`;
}

export function suggestedSequenceTrace(reportsFolder: string): string {
  return `${reportsFolder.split('\\').join('/')}/sequence.ndjson`;
}

export function sequenceDeclarationLine(trace: string): string {
  return `"sequenceTrace": ${JSON.stringify(trace)}`;
}

export function firstMissingStage({ declaredTrace, runWritten, traceWritten, otherSdkStarted }: SequenceFacts): SequenceStage {
  if (declaredTrace === undefined) return 'declare';
  if (!runWritten) return 'run';
  if (otherSdkStarted) return 'other-sdk';
  if (!traceWritten) return 'instrument';
  return 'untraced';
}
