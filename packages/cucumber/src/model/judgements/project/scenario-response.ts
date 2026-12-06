import type { AnsweredAct } from '../../facts/run/observed-run';
import type { CapturedExchange } from '../../facts/run/execution';
import { readExchangeOf, type ReadExchange } from './http-answers/read-exchange';
import type { SequenceMessage } from '../../sequence/sequence-view';

export interface ScenarioResponse {
  readonly expected: readonly string[];
  readonly received: string;
  readonly unexpected: boolean;
  /** The message of the sequence whose answer is the code received: the one arrow the sequence shows as failed. */
  readonly message?: number;
  readonly answer?: Omit<ReadExchange, 'status'>;
}

/** The scenario checks the answer of its last act: the acts before it set the scene. */
export function scenarioResponseOf(
  expected: readonly string[],
  answered: readonly AnsweredAct[] | undefined,
  requests?: readonly CapturedExchange[],
): ScenarioResponse | undefined {
  const last = answered?.at(-1);
  if (last === undefined || expected.length === 0) return undefined;
  const received = String(last.status);
  const answer = answerOf(last, requests);
  return { expected, received, unexpected: !expected.includes(received), ...(answer === undefined ? {} : { answer }) };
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
