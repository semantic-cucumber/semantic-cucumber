import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { formatUnobservedChannels, openScenarioChannels, unobservedChannelsNotice } from '../../../src/runtime/systems/unobserved-channels';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');
const refusal = 'The push channel http://live refused the connection (401 Unauthorized).';

describe('formatUnobservedChannels', () => {
  it('says nothing when every scenario opened its channel', () => {
    expect(formatUnobservedChannels([], en)).toBe('');
  });

  it('names the scenarios, the first refusal, and what it means for their checks', () => {
    const notice = formatUnobservedChannels([{ scenario: 'The identity service is down', reason: refusal }], en);

    expect(notice).toContain('1 scenario ran without observing the push channel');
    expect(notice).toContain('A check on the channel or a message sent on it fails in such a scenario');
    expect(notice).toContain('(The identity service is down)');
    expect(notice).toContain(refusal);
  });

  it('names three scenarios at most, and counts them all', () => {
    const notice = formatUnobservedChannels(['a', 'b', 'c', 'd'].map((scenario) => ({ scenario, reason: refusal })), en);

    expect(notice).toContain('4 scenarios ran without observing the push channel');
    expect(notice).toContain('(a, b, c, …)');
  });

  it('is said in French too', () => {
    const notice = formatUnobservedChannels([{ scenario: 'a', reason: refusal }], fr);

    expect(notice).toContain('1 scénario a été joué sans observer le canal push');
  });
});

describe('openScenarioChannels', () => {
  const push = (family: string) => family === 'push';

  it('opens the channels of the family, and keeps a refusal under the name of the scenario for the end of the run', async () => {
    const opened: string[] = [];
    const channels = { watchAll: async () => void opened.push('push'), refusalOf: () => refusal };

    await openScenarioChannels(channels, push, { pickle: { id: 'p-1', name: 'The identity service is down' } });

    expect(opened).toEqual(['push']);
    expect(unobservedChannelsNotice(en)).toContain('(The identity service is down)');
  });

  // A retried scenario is one scenario, judged by its last attempt.
  it('names a scenario once however many attempts were refused, and forgets it when a later attempt opens', async () => {
    let refused: string | undefined = refusal;
    const channels = { watchAll: async () => undefined, refusalOf: () => refused };
    const attempt = (id: string) => ({ pickle: { id: 'p-retried', name: 'A retried scenario' }, testCaseStartedId: id });

    await openScenarioChannels(channels, push, attempt('1'));
    await openScenarioChannels(channels, push, attempt('2'));
    expect(unobservedChannelsNotice(en).match(/A retried scenario/g)).toHaveLength(1);

    refused = undefined;
    await openScenarioChannels(channels, push, attempt('3'));
    expect(unobservedChannelsNotice(en)).not.toContain('A retried scenario');
  });
});
