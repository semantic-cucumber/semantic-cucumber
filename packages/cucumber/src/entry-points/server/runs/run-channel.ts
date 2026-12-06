import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';

/** Injected so the page can trigger the real turnkey run without the server knowing docker or Cucumber. */
export interface Runner {
  readonly run: (onLine: (line: string) => void) => Promise<boolean>;
  /**
   * Stops the run going on: gently, it is interrupted as by Ctrl-C and tears its environment down before it
   * ends; forced, it ends at once, its environment left as it was.
   */
  readonly stop?: (force: boolean) => void;
}

/** How a run stopped at a reader's request: gently, its environment torn down, or forced, left up. */
export type RunStop = 'gentle' | 'forced';

/** How a run ended: a stopped run did not fail, it was asked to end. */
export interface RunEnd {
  readonly success: boolean;
  readonly stopped?: RunStop;
  /** The run wrote its report: a red suite or undefined steps fail the run, and its report is all the more worth reading. */
  readonly reported?: true;
}

/** Whether a run started at `since` wrote this file: an older one is the previous run's report. */
export function writtenSince(file: string): (since: number) => boolean {
  return (since) => {
    try {
      return fs.statSync(file).mtimeMs >= since;
    } catch {
      return false;
    }
  };
}

/**
 * The "run the tests" button of one project's page: one run at a time, its output kept for a reader who joins
 * late, followed live by every reader (server-sent events).
 */
export class RunChannel {
  private running = false;
  private stopping: RunStop | null = null;
  private finished: RunEnd | null = null;
  private readonly output: string[] = [];
  private readonly readers = new Set<ServerResponse>();

  constructor(
    private readonly runner: Runner,
    private readonly reportedSince: (since: number) => boolean = () => false,
  ) {}

  get isRunning(): boolean {
    return this.running;
  }

  /** Starts a run, unless one is going on already. */
  start(): 'started' | 'running' {
    if (this.running) return 'running';
    this.running = true;
    this.stopping = null;
    this.finished = null;
    this.output.length = 0;
    const startedAt = Date.now();
    this.broadcast(null, { reset: true });
    const onLine = (chunk: string): void => {
      this.output.push(chunk);
      this.broadcast(null, { line: chunk });
    };
    Promise.resolve()
      .then(() => this.runner.run(onLine))
      .then(
        (success) => ({ success }),
        (error: unknown) => {
          onLine(`\n${error instanceof Error ? error.message : String(error)}\n`);
          return { success: false };
        },
      )
      .then((result) => {
        const ended: RunEnd = this.stopping === null ? result : { success: false, stopped: this.stopping };
        const end: RunEnd = this.reportedSince(startedAt) ? { ...ended, reported: true } : ended;
        this.running = false;
        this.finished = end;
        this.broadcast('done', end);
      });
    return 'started';
  }

  /** Asks the run to stop: gently the first time, forced when asked again while it tears down. */
  stop(): 'stopping' | 'forced' | 'idle' {
    if (!this.running) return 'idle';
    const force = this.stopping !== null;
    this.stopping = force ? 'forced' : 'gentle';
    this.broadcast('stopping', { forced: force });
    this.runner.stop?.(force);
    return force ? 'forced' : 'stopping';
  }

  /** Replays what the run already wrote, then follows it. */
  follow(request: IncomingMessage, response: ServerResponse): void {
    response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
    this.readers.add(response);
    for (const line of this.output) send(response, null, { line });
    if (this.running && this.stopping !== null) send(response, 'stopping', { forced: this.stopping === 'forced' });
    if (this.finished !== null) send(response, 'done', this.finished);
    request.on('close', () => this.readers.delete(response));
  }

  private broadcast(event: string | null, data: unknown): void {
    for (const reader of this.readers) send(reader, event, data);
  }
}

function send(response: ServerResponse, event: string | null, data: unknown): void {
  response.write(`${event ? `event: ${event}\n` : ''}data: ${JSON.stringify(data)}\n\n`);
}
