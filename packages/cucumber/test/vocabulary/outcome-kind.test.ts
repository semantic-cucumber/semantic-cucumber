import { describe, expect, it } from 'vitest';
import { classifyOutcome, EXPECTED_CASES, expectedCasesFor, HTTP_ACCESSES, PAGE_ACCESSES } from '../../src/vocabulary/outcome-kind';

describe('the accesses a use case and a page declare', () => {
  it('lets a use case ask for a right beyond being signed in, as a page may', () => {
    expect(HTTP_ACCESSES).toEqual(['authenticated', 'restricted', 'public', 'login']);
    expect(PAGE_ACCESSES).toEqual(['public', 'authenticated', 'restricted']);
  });
});

describe('classifyOutcome', () => {
  it('classifies every 2xx as nominal', () => {
    expect(classifyOutcome('200')).toBe('nominal');
    expect(classifyOutcome('204')).toBe('nominal');
  });

  it('names the conventional 4xx', () => {
    expect(classifyOutcome('400')).toBe('badRequest');
    expect(classifyOutcome('401')).toBe('unauthenticated');
    expect(classifyOutcome('403')).toBe('forbidden');
    expect(classifyOutcome('404')).toBe('notFound');
    expect(classifyOutcome('409')).toBe('conflict');
    expect(classifyOutcome('429')).toBe('tooManyRequests');
  });

  it('classifies every 5xx as a server error, without presuming the cause', () => {
    expect(classifyOutcome('500')).toBe('serverError');
    expect(classifyOutcome('502')).toBe('serverError');
    expect(classifyOutcome('503')).toBe('serverError');
  });

  it('reads a 400 as a refused request, without presuming why, never as undetermined', () => {
    expect(classifyOutcome('400')).toBe('badRequest');
    expect(classifyOutcome('400', 'public')).toBe('badRequest');
    expect(classifyOutcome('400', 'login')).toBe('badRequest');
  });

  it('leaves a code outside the convention undetermined', () => {
    expect(classifyOutcome('301')).toBe('undetermined');
  });
});

describe('the cases a route is expected to cover, by its access', () => {
  it('reads a 401 on a login route as refused credentials, elsewhere as a caller without a token', () => {
    expect(classifyOutcome('401', 'login')).toBe('credentialsRefused');
    expect(classifyOutcome('401', 'public')).toBe('unauthenticated');
    expect(classifyOutcome('401')).toBe('unauthenticated');
  });

  it('expects no malformed request, whatever the access: a 400 alone cannot prove one', () => {
    expect(expectedCasesFor('authenticated')).toEqual(['nominal', 'unauthenticated', 'forbidden', 'notFound']);
    expect(expectedCasesFor('public')).toEqual(['nominal', 'unauthenticated', 'forbidden', 'notFound']);
    expect(expectedCasesFor('login')).toEqual(['nominal', 'unauthenticated', 'forbidden', 'credentialsRefused', 'notFound']);
  });

  it('adds refused credentials to the template of a login route only', () => {
    expect(expectedCasesFor('login')).toContain('credentialsRefused');
    expect(expectedCasesFor('authenticated')).toEqual(EXPECTED_CASES);
    expect(expectedCasesFor('public')).toEqual(EXPECTED_CASES);
    expect(expectedCasesFor()).toEqual(EXPECTED_CASES);
  });
});

describe('a business refusal', () => {
  it('reads a 422 as a rule of the business refusing a well-formed request, never as undetermined', () => {
    expect(classifyOutcome('422')).toBe('businessRefusal');
  });
});
