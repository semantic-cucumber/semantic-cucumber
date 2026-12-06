import { describe, expect, it } from 'vitest';
import { servedResponseOf } from '../../../../../src/model/judgements/project/http-answers/served-response';

const FILE = { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 };

describe('what a mock served', () => {
  it('is a file when a file answered the call, whatever text sits beside it', () => {
    expect(servedResponseOf({ status: 200, text: undefined, file: FILE })).toEqual({ kind: 'file', file: FILE });
  });

  it('is JSON, indented, when the body reads as JSON', () => {
    expect(servedResponseOf({ status: 200, text: '{"sku":"mug"}' })).toEqual({ kind: 'json', text: '{\n  "sku": "mug"\n}' });
  });

  it('is a text when the body does not read as JSON', () => {
    expect(servedResponseOf({ status: 200, text: 'plain words' })).toEqual({ kind: 'text', text: 'plain words' });
  });

  it('is nothing when the mock answered an empty body, or no body', () => {
    expect(servedResponseOf({ status: 503, text: '' })).toEqual({ kind: 'none' });
    expect(servedResponseOf({ status: 503, text: undefined })).toEqual({ kind: 'none' });
  });

  it('was not captured when the run kept neither a status nor a body', () => {
    expect(servedResponseOf({ status: null, text: undefined })).toEqual({ kind: 'uncaptured' });
  });

  it('is JSON when the run kept the body already decoded', () => {
    expect(servedResponseOf({ status: 200, text: { sku: 'mug' } })).toEqual({ kind: 'json', text: '{\n  "sku": "mug"\n}' });
  });
});
