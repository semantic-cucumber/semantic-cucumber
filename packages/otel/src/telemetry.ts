/** Out of `register`, which can only be side effects, so the logic is tested without OpenTelemetry or the process lifecycle. */

/** Both the trace file's path and the switch. */
export const TRACE_FILE_ENV = 'SEMANTIC_CUCUMBER_TRACE_FILE';

/** Not NodeSDK itself, to keep this module uncoupled. */
export interface SequenceSdk {
  start(): void;
  shutdown(): Promise<void>;
}

export interface StartSequenceTelemetryOptions {
  createSdk: (traceFilePath: string) => SequenceSdk;
  /** To denounce, never degrade silently. */
  onMissingTraceFile?: () => void;
  /**
   * Whether another OpenTelemetry SDK already holds the process: the API takes one per process, and a second one
   * fails to register without a word.
   */
  isTracingTaken?: () => boolean;
  /** Called instead of starting, with the trace file, so the service's output and the report can say why. */
  onTracingTaken?: (traceFilePath: string) => void;
  /** Called once started, with the trace file, so the report knows the service is instrumented before any span. */
  onStarted?: (traceFilePath: string) => void;
  env?: Record<string, string | undefined>;
  registerShutdown?: (shutdown: () => Promise<void>) => void;
}

/** `undefined` when nothing was mounted. */
export function startSequenceTelemetry(
  options: StartSequenceTelemetryOptions,
): SequenceSdk | undefined {
  const env = options.env ?? process.env;
  const traceFilePath = env[TRACE_FILE_ENV];

  if (!traceFilePath) {
    options.onMissingTraceFile?.();
    return undefined;
  }

  if (options.isTracingTaken?.() === true) {
    options.onTracingTaken?.(traceFilePath);
    return undefined;
  }

  const sdk = options.createSdk(traceFilePath);
  sdk.start();
  options.onStarted?.(traceFilePath);

  const registerShutdown = options.registerShutdown ?? registerFlushOnExit;
  registerShutdown(() => sdk.shutdown());

  return sdk;
}

/** The part of `process` the shutdown hook needs, injectable for the test. */
export interface ShutdownProcess {
  once(signal: 'beforeExit' | 'SIGTERM', listener: () => void): unknown;
  listenerCount(signal: 'SIGTERM'): number;
  kill(pid: number, signal: 'SIGTERM'): unknown;
  readonly pid: number;
}

/** A last span in flight would otherwise miss the file: flush on `beforeExit` and on `SIGTERM`, how a test container is stopped. */
export function registerFlushOnExit(shutdown: () => Promise<void>, target: ShutdownProcess = process): void {
  target.once('beforeExit', () => {
    void shutdown();
  });
  target.once('SIGTERM', () => {
    // Listening to SIGTERM removes Node's default termination: once flushed, the signal is raised
    // again so the service still stops — unless the application handles it itself.
    void shutdown()
      .catch((error: unknown) => console.error('[semantic-cucumber/otel] the trace could not be flushed:', error))
      .then(() => {
        if (target.listenerCount('SIGTERM') === 0) target.kill(target.pid, 'SIGTERM');
      });
  });
}
