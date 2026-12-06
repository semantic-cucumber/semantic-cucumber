import { describe, expect, it } from 'vitest';
import { buildsAFront } from '../../../../src/model/judgements/project/front-project';

const PAGES = [{ kind: 'layout' }, { kind: 'page', route: '/tasks' }];

describe('a project that builds a front', () => {
  it('recognises a front by the infra it declares, before it declares any page', () => {
    expect(buildsAFront([], 'front')).toBe(true);
  });

  it('recognises a front by its pages, its infra unread', () => {
    expect(buildsAFront(PAGES, undefined)).toBe(true);
  });

  it('leaves a back as it is', () => {
    expect(buildsAFront([], 'back')).toBe(false);
    expect(buildsAFront([], undefined)).toBe(false);
  });
});
