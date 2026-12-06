import { describe, expect, it } from 'vitest';
import { httpCodeMeaning } from '../../../../../src/model/judgements/project/http-answers/http-code-meaning';

describe('the meaning of an HTTP code', () => {
  it('reads a success, a redirection, a refusal of the request and a failure of the server by the family of the code', () => {
    expect(['200', '204', '302', '400', '404', '409', '500', '503'].map(httpCodeMeaning)).toEqual([
      'success',
      'success',
      'redirect',
      'clientError',
      'clientError',
      'clientError',
      'serverError',
      'serverError',
    ]);
  });

  it('reads a code given as a number as the same code written', () => {
    expect(httpCodeMeaning(404)).toBe(httpCodeMeaning('404'));
  });

  it('says nothing of what is not an HTTP code', () => {
    expect(['', '42', 'ok', '700'].map(httpCodeMeaning)).toEqual([undefined, undefined, undefined, undefined]);
  });
});
