import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ActorView } from '../../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, inCustomers, openSession, type LspSession } from '../lsp-session';

const CUSTOMER_ACTOR = 'test/integration/semantics/actors/customer.actor.ts';
const USE_CASES = 'test/integration/semantics/domains/accounts/use-cases.ts';
const DELETE_ACCOUNT = 'test/integration/features/accounts/delete-account.feature';

function lineOf(relative: string, text: string): number {
  const line = fs.readFileSync(path.join(CUSTOMERS, relative), 'utf8').split('\n').findIndex((written) => written.includes(text));
  if (line < 0) throw new Error(`${text} is not in ${relative}`);
  return line;
}

const reveal = (relative: string, line: number) => ({
  title: '',
  command: 'semanticCucumber.reveal',
  arguments: [{ location: { uri: inCustomers(relative), range: { start: { line, character: 0 }, end: { line, character: 0 } } } }],
});
const openActor = (target: string) => ({ title: '', command: 'semanticCucumber.openView', arguments: [{ kind: 'actors', target }] });

let session: LspSession;

beforeAll(async () => {
  session = await openSession();
});

afterAll(async () => {
  await session.shutdown();
});

const actorView = (target: string) => session.request<ActorView>('semanticCucumber/actorView', { target });

describe('the view of one actor', () => {
  it('names the actor, its nature and its class, and sums up what it does', async () => {
    const view = await actorView('customer');
    if ('unavailable' in view) throw new Error(view.unavailable);
    const [customer] = view.actors;

    expect(view.title).toBe('Actor view — Customer');
    expect(view.actors).toHaveLength(1);
    expect(customer?.name).toBe('Customer');
    expect(customer?.kind).toBe('human');
    expect(customer?.intention).toBe('actorHuman');
    expect(customer?.declaration).toEqual({ text: 'Customer', link: reveal(CUSTOMER_ACTOR, lineOf(CUSTOMER_ACTOR, 'export class Customer')) });
    expect(customer?.summary).toMatch(/^\d+ use cases · plays a use case in \d+ scenarios · named in \d+ scenarios$/);
  });

  it('counts the scenarios naming the actor as the lens on its class does, apart from those where it plays a use case', async () => {
    const view = await actorView('customer');
    if ('unavailable' in view) throw new Error(view.unavailable);
    const lenses = await session.request<{ command?: { title: string } }[]>('textDocument/codeLens', { textDocument: { uri: inCustomers(CUSTOMER_ACTOR) } });
    const appears = lenses.map((lens) => /^appears in (\d+) scenarios?$/.exec(lens.command?.title ?? '')?.[1]).find((count) => count !== undefined);
    const [, plays, named] = /plays a use case in (\d+) scenarios? · named in (\d+) scenarios?$/.exec(view.actors[0]?.summary ?? '') ?? [];

    expect(named).toBe(appears);
    expect(Number(plays)).toBeLessThanOrEqual(Number(named));
  });

  it('lists each use case it plays, with the scenarios where it does, by feature', async () => {
    const view = await actorView('customer');
    if ('unavailable' in view) throw new Error(view.unavailable);
    const useCases = view.actors[0]?.groups.flatMap((group) => group.useCases) ?? [];

    expect(useCases.find((useCase) => useCase.title === 'Delete my account')).toEqual({
      title: 'Delete my account',
      badge: { text: '1 scenario' },
      implementedBy: { text: 'implemented by', name: { text: 'deleteAccount', link: reveal(USE_CASES, lineOf(USE_CASES, 'export const deleteAccount')) } },
      routes: ['DELETE /customers/me'],
      features: [
        {
          feature: { text: DELETE_ACCOUNT, link: reveal(DELETE_ACCOUNT, 0) },
          scenarios: [{ text: 'A customer deletes the account', link: reveal(DELETE_ACCOUNT, lineOf(DELETE_ACCOUNT, 'Scenario: A customer deletes the account')) }],
        },
      ],
    });
  });

  it('keeps its use cases in one group when they all come from one feature folder', async () => {
    const view = await actorView('customer');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.actors[0]?.groups.map((group) => group.heading)).toEqual([undefined]);
  });

  it('leads to every other actor of the project', async () => {
    const view = await actorView('customer');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.others).toEqual({
      heading: 'Other actors',
      actors: [
        { name: { text: 'Internal service', link: openActor('internal service') }, kind: 'service', intention: 'actorService' },
        { name: { text: 'Support agent', link: openActor('support agent') }, kind: 'human', intention: 'actorHuman' },
        { name: { text: 'Visitor', link: openActor('visitor') }, kind: 'anonymous', intention: 'actorAnonymous' },
      ],
    });
  });
});

describe('the view of every actor', () => {
  it('shows them all, by name, without the list of the others', async () => {
    const view = await actorView('all');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.title).toBe('Actor view — all actors');
    expect(view.actors.map((actor) => actor.name)).toEqual(['Customer', 'Internal service', 'Support agent', 'Visitor']);
    expect(view.others).toBeUndefined();
  });

  it('names the class the library provides an actor with, which leads nowhere', async () => {
    const view = await actorView('all');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.actors.find((actor) => actor.name === 'Visitor')?.declaration).toEqual({ text: 'Actors.Anonymous' });
  });
});

describe('an actor type the project does not declare', () => {
  it('says so', async () => {
    expect(await actorView('ghost')).toEqual({ unavailable: 'No actor type named “ghost” in this project.' });
  });
});
