import type { RecordedRequest } from './external-api.driver';
import { JournalObservable, rewoundJournal, type JournalMark } from '../core/journal';
import { everyMockedCall, mockedCallsByServer } from '../drivers/mounted-drivers';
import { isCallOn, type ApiRoute } from './operations/recorded-calls';

/** Every call the mock server received, whatever stub served it: marked and read like any journal. */
export class ApiCalls extends JournalObservable<RecordedRequest> {
  readonly name = 'api:calls';

  protected async entries(): Promise<readonly RecordedRequest[]> {
    return everyMockedCall();
  }

  // Each mock server keeps its own history: one count over all of them would slice one server's calls by another's.
  override async mark(): Promise<JournalMark> {
    const servers = await mockedCallsByServer();
    return { at: servers.reduce((total, { calls }) => total + calls.length, 0), bySource: Object.fromEntries(servers.map(({ address, calls }) => [address, calls.length])) };
  }

  override async since(mark: JournalMark): Promise<RecordedRequest[]> {
    return (await mockedCallsByServer()).flatMap(({ address, calls }) => {
      const from = mark.bySource?.[address] ?? 0;
      if (calls.length < from) throw rewoundJournal(`${this.name}${address === '' ? '' : ` ${address}`}`, from, calls.length);
      return calls.slice(from);
    });
  }
}

export function callsOffRoutes(calls: readonly RecordedRequest[], routes: readonly ApiRoute[]): RecordedRequest[] {
  return calls.filter((call) => !routes.some((route) => isCallOn(route, call)));
}
