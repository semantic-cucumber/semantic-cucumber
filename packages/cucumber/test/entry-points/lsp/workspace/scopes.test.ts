import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Hover } from 'vscode-languageserver-protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from '../lsp-session';

const SHIPPING = path.resolve(CUSTOMERS, '../shipping');
const TRACK_PARCEL = path.join(SHIPPING, 'test/integration/features/shipping/track-parcel.feature');
const DRAFT_STEPS = path.join(SHIPPING, 'test/integration/steps/scope-draft.steps.ts');
const DRAFT_FEATURE = path.join(SHIPPING, 'test/integration/features/shipping/scope-draft.feature');

const draftFeature = [
  'Feature: Scope draft',
  '',
  '  Scenario: In scope',
  '    Given the parcel of the order "o-2" of "Alice" left with "TRK-2"',
  '    And Carol is a customer',
  '    And Carol works for Alice',
  '    When Carol tracks the parcel of the order "o-2"',
  '',
  '  Scenario: Out of scope',
  '    Given the parcel of the order "o-2" of "Alice" left with "TRK-2"',
  '    And Carol is a customer',
  '    And Carol works for Bob',
  '    When Carol tracks the parcel of the order "o-2"',
  '',
].join('\n');

let session: LspSession;

beforeAll(async () => {
  session = await openSession(SHIPPING);
  session.open(
    uriOf(DRAFT_STEPS),
    [
      "import { Given } from '@semantic-cucumber/cucumber';",
      '',
      "Given.ActorHasAccessToScope('{actor} works for Alice', 'Alice', () => undefined);",
      "Given.ActorHasAccessToScope('{actor} works for Bob', 'Bob', () => undefined);",
      '',
    ].join('\n'),
  );
  session.open(uriOf(DRAFT_FEATURE), draftFeature);
});

afterAll(async () => {
  await session.shutdown();
});

async function hoverOver(file: string, text: string, step: string): Promise<string> {
  const line = text.split('\n').findIndex((written) => written.includes(step));
  const hover = await session.request<Hover | null>('textDocument/hover', {
    textDocument: { uri: uriOf(file) },
    position: { line, character: (text.split('\n')[line] ?? '').indexOf(step) + step.length - 1 },
  });
  return hover === null ? '' : (hover.contents as { value: string }).value;
}

describe('hovering a step that places a resource in a scope', () => {
  it('shows the scopes of its scenario, the resource it places standing out', async () => {
    const text = fs.readFileSync(TRACK_PARCEL, 'utf8');
    const line = text.split('\n').findIndex((written) => written.includes('the parcel of the order "o-2"'));
    const markdown = await hoverOver(TRACK_PARCEL, text, 'the parcel of the order "o-2"');

    expect(markdown).toContain(['**Scopes of this scenario**', '', '- 📂 **Alice**', `  - ✚ **[o-2](${uriOf(TRACK_PARCEL)}#L${line + 1})** — this step`].join('\n'));
  });
});

describe('hovering a step that grants an actor a scope', () => {
  it('says the actor is put in the scope of the act, the resource being placed there', async () => {
    const markdown = await hoverOver(DRAFT_FEATURE, draftFeature, 'Carol works for Alice');

    expect(markdown).toContain('✓ **Carol reaches the When\'s resource** — this step gives them access to "Alice", the scope it lies in');
    expect(markdown).toContain(`- ✓ [o-2](${uriOf(DRAFT_FEATURE)}#L7) in "Alice" — within reach`);
  });

  it('says the actor is left out of scope, the act targeting a resource placed elsewhere', async () => {
    const markdown = await hoverOver(DRAFT_FEATURE, draftFeature, 'Carol works for Bob');

    expect(markdown).toContain('⊘ **Carol does not reach the When\'s resource** — this step gives them access to "Bob", but the resource is placed elsewhere: the scenario tests an out-of-scope case');
    expect(markdown).toContain(`- ⊘ [o-2](${uriOf(DRAFT_FEATURE)}#L13) in "Alice" — out of reach`);
  });
});
