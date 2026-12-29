import { LIVE_SCENARIOS_VARIABLE } from '../../../../configuration/project/run-variables';
import type { RunHost } from './run-host';

export class LiveEvents {
  private constructor(
    readonly enabled: boolean,
    private readonly tell: (line: string) => void,
  ) {}

  static of(host: RunHost): LiveEvents {
    return new LiveEvents(host.environment[LIVE_SCENARIOS_VARIABLE] === '1', host.tell);
  }

  send(line: string): void {
    if (this.enabled) this.tell(line);
  }
}
