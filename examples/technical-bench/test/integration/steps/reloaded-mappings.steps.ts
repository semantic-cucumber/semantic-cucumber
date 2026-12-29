import { Before, Then, When } from '@semantic-cucumber/cucumber';

import { postNotice } from '../semantics/domains/http/use-cases';
import { CATALOG_NOTICE_STUB, catalog } from '../semantics/systems/catalog';

const PARTNERS_URL = process.env['PARTNERS_URL'] ?? 'http://localhost:9197';

interface Mapping {
  readonly id: string;
  readonly name?: string;
}

// What a suite managing its own WireMock does: drop its mapping and post it again, under a new identifier.
Before({ tags: '@suite-reloads-mappings' }, async () => {
  const { mappings } = (await (await fetch(`${PARTNERS_URL}/__admin/mappings`)).json()) as { mappings: Mapping[] };
  const mapping = mappings.find((candidate) => candidate.name === CATALOG_NOTICE_STUB);
  if (mapping === undefined) throw new Error(`No mapping named "${CATALOG_NOTICE_STUB}" to reload.`);

  const full = (await (await fetch(`${PARTNERS_URL}/__admin/mappings/${mapping.id}`)).json()) as Record<string, unknown>;
  await fetch(`${PARTNERS_URL}/__admin/mappings/${mapping.id}`, { method: 'DELETE' });
  const { id: _previous, uuid: _uuid, ...definition } = full;
  await fetch(`${PARTNERS_URL}/__admin/mappings`, { method: 'POST', body: JSON.stringify(definition), headers: { 'Content-Type': 'application/json' } });
});

When.ActorPerforms('{actor} posts the notice {text:string}', ({ actor, text }) => actor.performs(postNotice, { text }));

Then.Fact('the catalog receives the notice {text:string}').requested(catalog.postNotice, (calls, { text }) =>
  calls.should.contain({ body: { text } }),
);

// Read by the stub's name, unlike .requested, which reads by route.
Then('the catalog notice stub has received the notice {string}', async (text: string) => {
  const calls = await catalog.noticeStubCalls();
  if (!calls.some((call) => (call.body as { text?: string } | undefined)?.text === text)) {
    throw new Error(`The stub "${CATALOG_NOTICE_STUB}" received no notice "${text}".`);
  }
});
