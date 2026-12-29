import { AsyncLocalStorage } from 'node:async_hooks';
import { type Repetition } from '../../fact-checks/effects';
import { earlyEmptinessLog } from '../closing/early-emptiness-log';

interface Round {
  onlyEmptiness: boolean;
}

// The checks chained with .and run together: each round answers for itself alone.
const roundContext = new AsyncLocalStorage<Round>();

export function noteEmptinessRead(): void {
  const round = roundContext.getStore();
  if (round !== undefined) round.onlyEmptiness = true;
}

async function readingEmptiness<Result>(run: () => Result): Promise<{ readonly result: Awaited<Result>; readonly onlyEmptiness: boolean }> {
  const round: Round = { onlyEmptiness: false };
  const result = await roundContext.run(round, run);
  return { result, onlyEmptiness: round.onlyEmptiness };
}

/** An emptiness that holds at the first read may be that of a list not drawn yet: it is noticed, never failed. */
export function noticingEarlyEmptiness(repetition: Repetition | undefined): Repetition {
  return async (run) => {
    let roundCount = 0;
    let onlyEmptiness = false;
    const counted = async (): Promise<unknown> => {
      roundCount += 1;
      const round = await readingEmptiness(run);
      onlyEmptiness = round.onlyEmptiness;
      return round.result;
    };
    const outcome = await (repetition === undefined ? counted() : repetition(counted));
    if (roundCount === 1 && onlyEmptiness) earlyEmptinessLog.notice();
    return outcome;
  };
}
