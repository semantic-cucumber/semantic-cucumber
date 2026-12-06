import { describe, expect, it } from 'vitest';
import { scenarioCaseOf, scenarioCases } from '../../../../../src/model/judgements/project/cases/scenario-cases';

describe('the cases a scenario covers', () => {
  it('reads any 2xx as nominal when the scope says nothing against it', () => {
    expect(scenarioCases(['201'], undefined)).toEqual(['nominal']);
    expect(scenarioCases(['204'], 'nominal')).toEqual(['nominal']);
  });

  it('names an error case by its code', () => {
    expect(scenarioCases(['401'], undefined)).toEqual(['unauthenticated']);
    expect(scenarioCases(['400'], undefined)).toEqual(['badRequest']);
  });

  it('reads an out of scope refusal, a 404 included, as the forbidden case', () => {
    expect(scenarioCases(['404'], 'forbiddenCovered')).toEqual(['forbidden']);
  });

  it('reads an out of scope 2xx that moved nothing as the forbidden case', () => {
    expect(scenarioCases(['204'], 'isolated')).toEqual(['forbidden']);
  });

  it('gives a leak no case: its 2xx is no nominal', () => {
    expect(scenarioCases(['200'], 'possibleLeak')).toEqual([]);
  });

  it('counts a scenario whose outcome was never read as undetermined', () => {
    expect(scenarioCases([], undefined)).toEqual(['undetermined']);
  });

  it('names each case once, whatever the number of codes of its class', () => {
    expect(scenarioCases(['200', '204', '404'], undefined)).toEqual(['nominal', 'notFound']);
  });
});

describe("a scenario's case as the model hands it", () => {
  it('carries the scope relation and reading once a run judged them', () => {
    expect(scenarioCaseOf(['403'], { relation: { kind: 'outOfScope', resource: 'w-1' }, reading: 'forbiddenCovered' })).toEqual({
      cases: ['forbidden'],
      scope: { relation: 'outOfScope', reading: 'forbiddenCovered' },
    });
  });

  it('carries no scope when nothing judged it', () => {
    expect(scenarioCaseOf(['200'], undefined)).toEqual({ cases: ['nominal'] });
  });

  it('keeps the relation of a scope whose outcome says nothing there', () => {
    expect(scenarioCaseOf(['500'], { relation: { kind: 'outOfScope', resource: 'g-1' }, reading: undefined })).toEqual({
      cases: ['serverError'],
      scope: { relation: 'outOfScope' },
    });
  });
});
