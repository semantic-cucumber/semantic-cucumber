import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { environmentAnnouncement, environmentEvent, keptAnnouncement } from '../../../../src/entry-points/cli/environment/environment-announcement';
import type { EnvironmentSession } from '../../../../src/entry-points/cli/environment/environment-session';

const translate = createTranslator(CATALOGS.en, 'en');
const MINUTE = 60_000;

const session: EnvironmentSession = {
  project: '/work/orders',
  stack: 'mysql',
  configuration: 'c',
  code: 'k',
  startedAt: 0,
  lastRunAt: 0,
  variables: {},
};

describe('what a run tells an IDE of its environment', () => {
  it('a cold start when nothing is kept, which may take minutes', () => {
    expect(environmentAnnouncement({ kind: 'start', keep: true }, translate, 0)).toEqual({
      environment: 'cold',
      label: 'cold start · a few minutes',
      message: 'No environment kept: cold start, this can take a few minutes.',
    });
  });

  it('the kept one reused, with when it started', () => {
    expect(environmentAnnouncement({ kind: 'reuse', session }, translate, 3 * MINUTE)).toEqual({
      environment: 'reused',
      startedAt: 0,
      label: 'environment reused',
      message: 'Environment reused (started 3 min ago).',
    });
  });

  it('a restart, with its cause', () => {
    const plan = { kind: 'start', keep: true, stopped: { project: '/work/orders', cause: 'code' } } as const;

    expect(environmentAnnouncement(plan, translate, 0)).toEqual({
      environment: 'restarted',
      cause: 'code',
      label: 'restarting the environment · a few minutes',
      message: "The kept environment is restarted: the application's code changed since it started.",
    });
  });

  it('a cold start, after stopping the one another project kept', () => {
    const plan = { kind: 'start', keep: true, stopped: { project: '/work/inventory', cause: 'oneAtATime' } } as const;

    expect(environmentAnnouncement(plan, translate, 0)).toMatchObject({ environment: 'cold' });
  });

  it('the environment kept, its project, its session file and when it stops', () => {
    expect(keptAnnouncement({ name: 'orders', sessionFile: '/home/me/environment.json' }, translate)).toEqual({
      environment: 'kept',
      name: 'orders',
      sessionFile: '/home/me/environment.json',
      idleMinutes: 10,
      message: 'Environment kept: it stops after 10 min without a run, or with semantic-cucumber env down.',
    });
  });

  it('is one line the report page and the IDE read, never a sentence of the console', () => {
    expect(environmentEvent({ environment: 'cold', label: 'l', message: 'm' })).toBe('@@ENV@@{"environment":"cold","label":"l","message":"m"}');
  });
});
