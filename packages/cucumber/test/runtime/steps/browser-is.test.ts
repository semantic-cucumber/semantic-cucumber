import { afterEach, describe, expect, it } from 'vitest';
import { Drivers, useDrivers, type BrowserClient, type BrowserConditions } from '@semantic-cucumber/system';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import { OPERATIONS_BY_KEYWORD, type SemanticOperation } from '../../../src/vocabulary/steps/convention';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { stepHarness } from './play-step';

function browserUnderConditions(): BrowserConditions[] {
  const applied: BrowserConditions[] = [];
  const client = {
    async open() {},
    async navigate() {},
    async currentUrl() {
      return '/';
    },
    async applyConditions(conditions: BrowserConditions) {
      applied.push(conditions);
    },
    async snapshot() {
      return { subject: '', items: [] };
    },
    async isVisible() {
      return false;
    },
    async click() {},
    async fill() {},
    async select() {},
    async close() {},
  } satisfies BrowserClient;
  useDrivers({ browser: Drivers.browser(client) });
  return applied;
}

function operations() {
  const harness = stepHarness({ actors: {} });
  const ops = withOperations(harness.define, { phrases: harness.phrases }) as unknown as Record<SemanticOperation, (...args: unknown[]) => unknown>;
  return { ...harness, ops };
}

afterEach(() => forgetDrivers());

describe('Given.BrowserIs: the conditions a scenario plays the browser under', () => {
  it('is a Given, setting the scene, never an act nor a check', () => {
    expect(OPERATIONS_BY_KEYWORD.Given).toContain('BrowserIs');
    expect(OPERATIONS_BY_KEYWORD.When).not.toContain('BrowserIs');
    expect(OPERATIONS_BY_KEYWORD.Then).not.toContain('BrowserIs');
  });

  it('sets the conditions written in it', async () => {
    const applied = browserUnderConditions();
    const { ops, play } = operations();
    ops.BrowserIs('the browser is offline', { online: false });

    await play('the browser is offline');

    expect(applied).toEqual([{ online: false }]);
  });

  it('computes the conditions from the phrase when they depend on it', async () => {
    const applied = browserUnderConditions();
    const { ops, play } = operations();
    ops.BrowserIs('it is {time:string} on {date:string}', ({ time, date }: Record<string, string>) => ({ clock: `${date}T${time}Z` }));

    await play('it is "09:12:00" on "2026-11-04"');

    expect(applied).toEqual([{ clock: '2026-11-04T09:12:00Z' }]);
  });

  it('refuses a phrase that says no condition, with the form to write', () => {
    expect(() => operations().ops.BrowserIs('the screen is a phone')).toThrow(/BrowserIs\('the screen is a phone', \{ screen: \{ width, height \} \}\)/u);
  });

  it('refuses something that is neither conditions nor a function computing them', () => {
    expect(() => operations().ops.BrowserIs('the browser is offline', 'offline')).toThrow(/conditions/u);
  });
});
