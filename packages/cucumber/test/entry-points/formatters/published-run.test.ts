import { describe, expect, it } from 'vitest';
import { REDACTED } from '@semantic-cucumber/system/internal';
import { publishedRun } from '../../../src/entry-points/formatters/published-run';
import { withoutMachineFolders } from '../../../src/support/text/machine-folders';
import type { ScenarioRun } from '../../../src/model/facts/run/execution';

const withoutFolders = withoutMachineFolders({ project: '/home/alice/shop', home: '/home/alice' });
const signIn = 'When Alice signs in with password: "correct horse"';
const failedRun: ScenarioRun = {
  feature: 'Sign in with password: "correct horse"',
  scenario: 'Alice signs in with password: "correct horse"',
  line: 3,
  status: 'failed',
  durationMs: 12,
  steps: [{ text: signIn, status: 'failed', message: 'expected { password: "correct horse" } to deeply equal {}' }],
};

describe('a run as it is published', () => {
  // The analysis reads the same Gherkin: a step whose text changed would no longer find its line, nor its failure.
  it('keeps the feature, the scenario and the text of its steps as written, which join it to its analysis', () => {
    const published = publishedRun(failedRun, withoutFolders);

    expect([published.feature, published.scenario, published.steps?.[0]?.text]).toEqual([failedRun.feature, failedRun.scenario, signIn]);
  });

  it('masks the secrets of what it observed, the message of a failed step among them', () => {
    expect(publishedRun(failedRun, withoutFolders).steps?.[0]?.message).toBe(`expected { password: "${REDACTED}" } to deeply equal {}`);
  });

  // A client names the address it tried, with what authenticates it; a hook throws whatever it holds.
  it.each([
    ['in the query of the address', 'The push channel ws://live.example/feed?api_key=k-123 refused the connection (401)', 'k-123'],
    ['before the host of the address', 'The push channel ws://agent:hunter22@live.example/feed refused the connection (401)', 'hunter22'],
  ])('masks a secret %s of a channel refused, and in the message of a hook that failed', (_where, said, secret) => {
    const published = publishedRun({ ...failedRun, unobserved: [{ reason: 'channelRefused', system: 'ws:live', cause: said }], failedHooks: [{ kind: 'before', message: said }] }, withoutFolders);

    expect(published.unobserved?.[0]?.cause).toContain('refused the connection (401)');
    expect(JSON.stringify([published.unobserved, published.failedHooks])).not.toContain(secret);
  });

  it('names no folder of the machine in what it observed, and keeps the Gherkin as written', () => {
    const file = '/home/alice/shop/invoices/o1.pdf';
    const published = publishedRun({ ...failedRun, scenario: `Alice opens ${file}`, steps: [{ text: `When Alice opens ${file}`, status: 'failed', message: `cannot open ${file}` }], failedHooks: [{ kind: 'before', message: `no ${file}` }] }, withoutFolders);

    expect([published.scenario, published.steps?.[0]?.text]).toEqual([`Alice opens ${file}`, `When Alice opens ${file}`]);
    expect([published.steps?.[0]?.message, published.failedHooks?.[0]?.message]).toEqual(['cannot open invoices/o1.pdf', 'no invoices/o1.pdf']);
  });

  // In a container of development, the project lies in `/workspaces/orders`: its routes may start alike.
  it('keeps the routes a scenario called as they are, matched whole to those the application declares', () => {
    const inAContainer = withoutMachineFolders({ project: '/workspaces/orders', home: '/home/user' });
    const call = { method: 'GET', path: '/workspaces/orders/42' };
    const run = { ...failedRun, sutCalls: [call], undeclaredCalls: [{ ...call, count: 1 }], requests: [{ ...call, response: '{"invoice":"/workspaces/orders/invoices/o1.pdf"}' }] };

    const published = publishedRun(run, inAContainer);

    expect([published.sutCalls, published.undeclaredCalls]).toEqual([run.sutCalls, run.undeclaredCalls]);
    expect(published.requests).toEqual([{ ...call, response: '{"invoice":"invoices/o1.pdf"}' }]);
  });
});
