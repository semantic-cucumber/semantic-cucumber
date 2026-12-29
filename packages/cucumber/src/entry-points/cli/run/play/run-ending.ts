import { EXIT_CODE, type ExitCode } from '../../exit-code';

/**
 * How a run ends, whatever ends its process. Node leaves with 0 when nothing is left to wait for, and the suite's code
 * may call `process.exit(0)`, even as the environment of a red run comes down: neither makes a run that passed.
 */
export class RunEnding {
  private result: ExitCode | undefined;
  private readonly releases: (() => void)[] = [];

  private constructor(
    private readonly sayNoResult: () => void,
    private readonly host: NodeJS.Process,
  ) {}

  static watch(sayNoResult: () => void, host: NodeJS.Process = process): RunEnding {
    const ending = new RunEnding(sayNoResult, host);
    host.on('exit', ending.leaving);
    ending.onRelease(() => host.off('exit', ending.leaving));
    return ending;
  }

  hasResult(code: ExitCode): void {
    this.result = code;
  }

  onRelease(release: () => void): void {
    this.releases.push(release);
  }

  /** The command has answered: what its process still does is no longer the run's. */
  release(): void {
    for (const release of this.releases.splice(0)) release();
  }

  private readonly leaving = (code: number): void => {
    if (code !== EXIT_CODE.succeeded || this.result === EXIT_CODE.succeeded) return;
    this.host.exitCode = this.result ?? EXIT_CODE.projectAtFault;
    if (this.result === undefined) this.sayNoResult();
  };
}
