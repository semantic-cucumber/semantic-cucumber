import type { ScenarioResponse } from '../../../../../../../../model/judgements/project/scenario-response';
import type { PayloadEffect } from '../payload/payload-view';
import type { BoxStage } from './box-stage';

export function judgedCodesOf(response: ScenarioResponse | undefined): Pick<BoxStage, 'unexpected' | 'unanswered'> {
  if (response === undefined) return {};
  const { expected, received, unexpected } = response;
  if (received === undefined) return { unanswered: { expected } };
  return unexpected ? { unexpected: { expected, received } } : {};
}

// Written as a recorded call: the dialog of a payload already reads one, its request and its answer side by side.
export function answerPayloadsOf(response: ScenarioResponse | undefined): readonly PayloadEffect[] | undefined {
  if (response?.answer === undefined) return undefined;
  const { answer, received } = response;
  const { served } = answer;
  const sample = {
    method: answer.method,
    url: answer.path,
    responseStatus: received,
    ...(answer.request === undefined ? {} : { bodyText: answer.request }),
    ...(served.kind === 'json' || served.kind === 'text' ? { responseBodyText: served.text } : {}),
  };
  return [{ system: `${answer.method} ${answer.path}`, change: { kind: 'answer' }, samples: [JSON.stringify(sample)] }];
}
