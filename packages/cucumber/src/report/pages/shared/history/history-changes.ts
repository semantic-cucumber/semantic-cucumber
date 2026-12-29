import { serverReading } from '../../../shell/served/server-request';
import type { HistoryChangeItem } from './history-chart-view';
import type { ChangesQuestion } from './history-panel-drawer';

/** What the server said changed over a range; `answered` false when it could not say. */
export interface ChangesAnswer {
  readonly items: readonly HistoryChangeItem[];
  readonly answered: boolean;
}

/** Asks the server what changed between the two points of the question. */
export function askedChanges(address: string, question: ChangesQuestion, send: typeof serverReading = serverReading): Promise<ChangesAnswer> {
  return send(address, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ from: question.from, to: question.to }),
  })
    .then((response) => response.json() as Promise<readonly HistoryChangeItem[]>)
    .then(
      (items) => ({ items, answered: true }),
      () => ({ items: [], answered: false }),
    );
}
