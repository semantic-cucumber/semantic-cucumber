import type { RecordedRequest } from '@semantic-cucumber/system';
import { callsByOperation } from './undeclared/calls-by-operation';
import type { MockedRoute } from './undeclared/undeclared-calls';
import type { StaticCall } from '../../model/facts/run/observed-run';

/**
 * The mappings on the mock servers when a scenario begins, after the project's hooks: the suite's static ones. A
 * mapping a step posts is the scenario's, so its id is not among them.
 */
export class StaticMappings {
  private ids: ReadonlySet<string> | undefined;

  constructor(
    private readonly readIds: () => Promise<ReadonlySet<string>>,
    private readonly declaredRoutes: () => readonly MockedRoute[],
  ) {}

  async mark(): Promise<void> {
    this.ids = await this.readIds().catch(() => undefined);
  }

  /** `undefined` when the mappings could not be read: every call would otherwise pass for a static one. */
  served(calls: readonly RecordedRequest[]): readonly StaticCall[] | undefined {
    const ids = this.ids;
    if (ids === undefined) return undefined;
    return callsByOperation(calls.filter((call) => call.servedBy !== undefined && ids.has(call.servedBy.id)), this.declaredRoutes());
  }

}
