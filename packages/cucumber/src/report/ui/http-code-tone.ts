import { httpCodeMeaning, type HttpCodeMeaning } from '../../model/judgements/project/http-answers/http-code-meaning';

/** Never the colour of a failure: a code a scenario expects is no failure, whatever its family. */
export type HttpCodeTone = 'ok' | 'neutral' | 'caution';

/** A code the act got where the scenario expected another: the one code shown as a failure. */
export type ResponseTone = HttpCodeTone | 'failed';

const TONE_BY_MEANING: Readonly<Record<HttpCodeMeaning, HttpCodeTone>> = { success: 'ok', redirect: 'neutral', clientError: 'caution', serverError: 'caution' };

export function httpCodeToneOf(code: string | number): HttpCodeTone {
  const meaning = httpCodeMeaning(code);
  return meaning === undefined ? 'neutral' : TONE_BY_MEANING[meaning];
}
