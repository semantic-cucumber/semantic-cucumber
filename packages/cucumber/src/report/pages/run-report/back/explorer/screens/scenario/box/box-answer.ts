import type { ScenarioResponse } from '../../../../../../../../model/judgements/project/scenario-response';
import type { PayloadEffect } from '../payload/payload-view';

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
