import type { AnsweredAct } from '../../facts/run/observed-run';
import type { CapturedExchange } from '../../facts/run/execution';
import { readExchangeOf, type ReadExchange } from './http-answers/read-exchange';
import type { SequenceMessage } from '../../sequence/sequence-view';

export interface ScenarioResponse {
  readonly expected: readonly string[];
  /** Absent when no response was recorded for the act the scenario checks. */
  readonly received?: string;
  readonly unexpected: boolean;
  /** The message of the sequence whose answer is the code received: the one arrow the sequence shows as failed. */
  readonly message?: number;
  readonly answer?: Omit<ReadExchange, 'status'>;
}

export interface JudgedRun {
  readonly answeredActs?: readonly AnsweredAct[];
  readonly requests?: readonly CapturedExchange[];
  readonly status?: string;
}

/** The scenario checks the answer of the last act of its When: the other acts set the scene or clean up after it. */
export function scenarioResponseOf(expected: readonly string[], run: JudgedRun): ScenarioResponse | undefined {
  if (expected.length === 0) return undefined;
  const passed = run.status === undefined || run.status === 'passed';
  const judged = judgedActOf(run.answeredActs ?? [], passed);
  if (judged?.status === undefined) return passed ? undefined : { expected, unexpected: false };
  const received = String(judged.status);
  const answer = answerOf(judged, run.requests);
  return { expected, received, unexpected: !expected.includes(received), ...(answer === undefined ? {} : { answer }) };
}

// A run that stopped may have stopped before its act: the code a setup step got is not the answer judged. In a run that
// passed, an act of the When that gives no code back wraps the one that got it.
function judgedActOf(acts: readonly AnsweredAct[], passed: boolean): AnsweredAct | undefined {
  const ofTheWhen = acts.filter((act) => act.phase === 'when');
  const last = (ofTheWhen.length > 0 ? ofTheWhen : acts).at(-1);
  if (passed) return [...ofTheWhen].reverse().find((act) => act.status !== undefined) ?? last;
  return last?.phase === 'given' ? undefined : last;
}

function answerOf(act: AnsweredAct, requests: readonly CapturedExchange[] | undefined): ScenarioResponse['answer'] {
  const exchange = act.request === undefined ? undefined : requests?.[act.request];
  if (exchange === undefined) return undefined;
  const { status: _status, ...answer } = readExchangeOf(exchange);
  return answer;
}

export function answeredInSequence(response: ScenarioResponse, messages: readonly SequenceMessage[] | undefined): ScenarioResponse {
  if (!response.unexpected) return response;
  const indexes = (messages ?? []).flatMap((message, index) => (message.category === 'http.in' && String(message.answered) === response.received ? [index] : []));
  const last = indexes.at(-1);
  return last === undefined ? response : { ...response, message: last };
}
