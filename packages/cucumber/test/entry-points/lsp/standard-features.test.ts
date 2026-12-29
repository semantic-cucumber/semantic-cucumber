import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CodeAction, CodeLens, CompletionItem, Diagnostic, Hover, Location, LocationLink, SemanticTokens } from 'vscode-languageserver-protocol';
import { CUSTOMERS, inCustomers, openSession, type LspSession } from './lsp-session';

const FEATURE = 'test/integration/features/accounts/delete-account.feature';
const STEPS = 'test/integration/steps/accounts.steps.ts';
const USE_CASES = 'test/integration/semantics/domains/accounts/use-cases.ts';
const CUSTOMER_ACTOR = 'test/integration/semantics/actors/customer.actor.ts';
const featureUri = inCustomers(FEATURE);
const onDisk = fs.readFileSync(path.join(CUSTOMERS, FEATURE), 'utf8');

/** The 0-based line where `text` is written in a file of customers. */
function lineOf(relative: string, text: string): number {
  const line = fs.readFileSync(path.join(CUSTOMERS, relative), 'utf8').split('\n').findIndex((written) => written.includes(text));
  if (line < 0) throw new Error(`${text} is not in ${relative}`);
  return line;
}

const DELETES = lineOf(FEATURE, 'When Alice deletes the account');
const at = (line: number, character: number) => ({ textDocument: { uri: featureUri }, position: { line, character } });

let session: LspSession;

beforeAll(async () => {
  session = await openSession();
});

afterAll(async () => {
  await session.shutdown();
});

describe('the server, opened on a project', () => {
  it('announces the version of its contract and the tokens it colours', () => {
    const { capabilities } = session.initialized;

    expect(capabilities.experimental).toEqual({ semanticCucumber: { protocol: 1 } });
    expect(capabilities.semanticTokensProvider?.legend.tokenTypes).toEqual(['actorType', 'namedActor']);
  });
});

describe('going to a definition', () => {
  it('leads from a step to the definition that reads it', async () => {
    const found = await session.request<(Location | LocationLink)[]>('textDocument/definition', at(DELETES, 20));
    const targets = found.map((link) => ('targetUri' in link ? { uri: link.targetUri, line: link.targetRange.start.line } : { uri: link.uri, line: link.range.start.line }));

    expect(targets).toEqual([{ uri: inCustomers(STEPS), line: lineOf(STEPS, "deletes the account'") }]);
  });

  it('underlines the whole step while the author holds the key to go there, not the word under the pointer', async () => {
    const found = await session.request<LocationLink[]>('textDocument/definition', at(DELETES, 20));
    const text = fs.readFileSync(path.join(CUSTOMERS, FEATURE), 'utf8').split('\n')[DELETES] ?? '';
    const start = text.indexOf('Alice deletes the account');

    expect(found[0]?.originSelectionRange).toEqual({ start: { line: DELETES, character: start }, end: { line: DELETES, character: text.trimEnd().length } });
  });

  it('underlines only the name of an actor, which leads to its class', async () => {
    const found = await session.request<LocationLink[]>('textDocument/definition', at(DELETES, 10));
    const text = fs.readFileSync(path.join(CUSTOMERS, FEATURE), 'utf8').split('\n')[DELETES] ?? '';
    const start = text.indexOf('Alice');

    expect(found[0]?.originSelectionRange).toEqual({ start: { line: DELETES, character: start }, end: { line: DELETES, character: start + 'Alice'.length } });
  });

  it('leads from a named actor to the class of its type', async () => {
    const found = await session.request<(Location | LocationLink)[]>('textDocument/definition', at(DELETES, 10));
    const targets = found.map((link) => ('targetUri' in link ? { uri: link.targetUri, line: link.targetRange.start.line } : { uri: link.uri, line: link.range.start.line }));

    expect(targets).toEqual([{ uri: inCustomers(CUSTOMER_ACTOR), line: lineOf(CUSTOMER_ACTOR, 'export class Customer') }]);
  });
});

describe('hovering', () => {
  const markdownAt = async (line: number, character: number) => {
    const hover = await session.request<Hover | null>('textDocument/hover', at(line, character));
    return hover === null ? '' : (hover.contents as { value: string }).value;
  };

  it('tells of an actor its type, its nature and its class', async () => {
    expect(await markdownAt(DELETES, 10)).toContain(
      `**Customer** — human actor, class \`Customer\` in [${CUSTOMER_ACTOR}](${inCustomers(CUSTOMER_ACTOR)}#L${lineOf(CUSTOMER_ACTOR, 'export class Customer') + 1})`,
    );
  });

  it('tells of a step the use case it plays, who plays it, and where it is defined', async () => {
    const markdown = await markdownAt(DELETES, 20);

    expect(markdown).toMatch(/^\*\*Use case \[Delete my account\]\([^)]+\), played by Alice\*\*/);
    expect(markdown).toContain(`Defined in [${STEPS}:${lineOf(STEPS, "deletes the account'") + 1}](${inCustomers(STEPS)}#L${lineOf(STEPS, "deletes the account'") + 1})`);
  });

  it('offers to create the definition of a step no definition reads, the warning left to the diagnostic VS Code shows above', async () => {
    const uri = inCustomers('test/integration/features/accounts/hover-draft.feature');
    session.open(uri, 'Feature: Draft\n\n  Scenario: Draft\n    Given nobody wrote this step\n');
    const hover = await session.request<Hover | null>('textDocument/hover', { textDocument: { uri }, position: { line: 3, character: 12 } });
    const start = [{ kind: 'definition', at: { uri, range: { start: { line: 3, character: 10 }, end: { line: 3, character: 32 } } } }];

    expect((hover?.contents as { value: string }).value).toBe(
      `[Create a definition for this step…](command:semanticCucumber.startWizard?${encodeURIComponent(JSON.stringify(start))})`,
    );
  });
});

describe('hovering a When that receives an event', () => {
  const SHIPPING = path.resolve(CUSTOMERS, '../shipping');
  const CANCELLED = 'test/integration/features/shipping/cancelled-order.feature';
  const EVENTS = 'test/integration/semantics/messages/orders.ts';
  const SHIPPING_USE_CASES = 'test/integration/semantics/domains/shipping/use-cases.ts';
  const lineIn = (relative: string, text: string) => fs.readFileSync(path.join(SHIPPING, relative), 'utf8').split('\n').findIndex((written) => written.includes(text));
  const linkTo = (relative: string, text: string, label: string) => `[${label}](${uriOfShipping(relative)}#L${lineIn(relative, text) + 1})`;
  const uriOfShipping = (relative: string) => `file://${path.join(SHIPPING, relative)}`;
  let shipping: LspSession;

  beforeAll(async () => {
    shipping = await openSession(SHIPPING);
  });

  afterAll(async () => {
    await shipping.shutdown();
  });

  it('names the event it delivers and its topic, and the use case the scenario says it triggers', async () => {
    const line = lineIn(CANCELLED, 'When orders announces that the order "o-1"');
    const hover = await shipping.request<Hover | null>('textDocument/hover', { textDocument: { uri: uriOfShipping(CANCELLED) }, position: { line, character: 20 } });
    const markdown = hover === null ? '' : (hover.contents as { value: string }).value;

    expect(markdown.split('\n\n').slice(0, 2)).toEqual([
      `**Use case ${linkTo(SHIPPING_USE_CASES, 'export const stopShipment', 'Stop the shipment of a cancelled order')}, triggered by OrderCancelled**`,
      `📨 \`OrderCancelled\` · ${linkTo(EVENTS, 'export const orderCancelled', 'orderCancelled')} · \`orders\``,
    ]);
  });
});

describe('the diagnostics of a feature, as the editor shows it', () => {
  it('warns of a step no definition reads, from the text not yet saved', async () => {
    session.open(featureUri, `${onDisk.trimEnd()}\n    And nobody wrote this step\n`);
    const line = onDisk.trimEnd().split('\n').length;
    const diagnostics = await session.diagnostics(featureUri, (all) => all.some((d) => d.code === 'undefined'));

    expect(diagnostics.filter((d) => d.code === 'undefined')).toEqual([
      expect.objectContaining({
        severity: 2,
        source: 'semantic-cucumber',
        message: 'No step definition matches this step.',
        range: { start: { line, character: 8 }, end: { line, character: 30 } },
      }),
    ]);
  });

  it('follows each change of the text, saved or not', async () => {
    session.change(featureUri, 2, onDisk);

    const diagnostics = await session.diagnostics(featureUri, (all) => !all.some((d) => d.code === 'undefined'));

    expect(diagnostics.filter((d) => d.source === 'semantic-cucumber')).toEqual([]);
  });

  it('warns of a step two definitions read, which Cucumber refuses to run', async () => {
    const uri = inCustomers('test/integration/steps/ambiguous-draft.steps.ts');
    session.open(uri, "import { When } from '@cucumber/cucumber';\n\nWhen('Alice deletes the account', () => {});\n");
    const diagnostics = await session.diagnostics(featureUri, (all) => all.some((d) => d.code === 'ambiguous'));

    expect(diagnostics.find((d) => d.code === 'ambiguous')).toEqual(
      expect.objectContaining({ severity: 2, message: '2 step definitions match this step: Cucumber will refuse to run it.', range: expect.objectContaining({ start: { line: DELETES, character: 9 } }) }),
    );
    session.closeDocument(uri);
  });

  it('fades a plain Cucumber step, as any IDE fades code nothing needs', async () => {
    const steps = inCustomers('test/integration/steps/legacy-draft.steps.ts');
    const feature = inCustomers('test/integration/features/accounts/legacy-draft.feature');
    session.open(steps, "import { Given } from '@cucumber/cucumber';\n\nGiven('the clock is frozen', () => {});\n");
    session.open(feature, 'Feature: Legacy\n\n  Scenario: Legacy\n    Given the clock is frozen\n');
    const diagnostics = await session.diagnostics(feature, (all) => all.some((d) => d.code === 'plain'));

    expect(diagnostics.find((d) => d.code === 'plain')).toEqual(
      expect.objectContaining({ severity: 4, tags: [1], message: 'Plain Cucumber step, not migrated yet', range: { start: { line: 3, character: 10 }, end: { line: 3, character: 29 } } }),
    );
    session.closeDocument(steps);
    session.closeDocument(feature);
  });
});

describe('completing a step', () => {
  const itemsAt = async (uri: string, text: string, line: number, character: number) => {
    session.open(uri, text);
    const found = await session.request<CompletionItem[] | { items: CompletionItem[] }>('textDocument/completion', { textDocument: { uri }, position: { line, character } });
    return Array.isArray(found) ? found : found.items;
  };

  it('offers the actor types after an article', async () => {
    const items = await itemsAt(inCustomers('test/integration/features/accounts/complete-actor.feature'), 'Feature: C\n\n  Scenario: C\n    When the \n', 3, 13);

    expect(items.filter((item) => item.detail === 'actor type').map((item) => item.label).sort()).toEqual(['customer', 'internal service', 'support agent', 'visitor']);
  });

  it('offers the phrases of the keyword as snippets, each with what it touches', async () => {
    const items = await itemsAt(inCustomers('test/integration/features/accounts/complete-phrase.feature'), 'Feature: C\n\n  Scenario: C\n    When \n', 3, 9);

    expect(items.find((item) => item.label === '(the ){actor} deletes the account')).toEqual(
      expect.objectContaining({ kind: 3, detail: 'When.ActorPerforms', insertTextFormat: 2, labelDetails: expect.objectContaining({ description: 'Delete my account' }) }),
    );
  });
});

describe('an instant written in a step', () => {
  const steps = inCustomers('test/integration/steps/instant-draft.steps.ts');
  const feature = inCustomers('test/integration/features/accounts/instant-draft.feature');
  const definition = [
    "import { Given } from '@semantic-cucumber/cucumber';",
    "import { customersDb } from '../semantics/domains/accounts/views/customers.db';",
    '',
    "Given.Fact('{customer} opened an account {openedAt:instant}').applyIn(customersDb, (customersDb, { customer, openedAt }) => customersDb.openedAt(customer.customerId, openedAt));",
    '',
  ].join('\n');
  const scenario = (written: string) => `Feature: Instants\n\n  Scenario: Instants\n    Given Alice is a customer\n    Given Alice opened an account ${written}\n`;
  const valueStart = '    Given Alice opened an account '.length;

  beforeAll(() => session.open(steps, definition));
  afterAll(() => session.closeDocument(steps));

  it('underlines in red the instant alone when it is misspelt, saying how to write one, in place of the step no definition reads', async () => {
    session.open(feature, scenario('8 dayz ago'));
    const diagnostics = await session.diagnostics(feature, (all) => all.some((d) => d.code === 'miswrittenInstant'));

    expect(diagnostics.filter((d) => d.code === 'miswrittenInstant' || d.code === 'undefined')).toEqual([
      expect.objectContaining({
        severity: 1,
        source: 'semantic-cucumber',
        message: '"8 dayz ago" is not an instant. Write it as 8 days ago, in 2 hours, now or just now.',
        range: { start: { line: 4, character: valueStart }, end: { line: 4, character: valueStart + '8 dayz ago'.length } },
      }),
    ]);
    session.closeDocument(feature);
  });

  // Its text holds a placeholder, not the instant each row plays: the row is what the warning names.
  it('leaves a step of an outline to the warning of a step no definition reads', async () => {
    session.open(feature, 'Feature: Instants\n\n  Scenario Outline: Instants\n    Given Alice is a customer\n    Given Alice opened an account <when>\n\n    Examples:\n      | when      |\n      | yesterday |\n');
    const diagnostics = await session.diagnostics(feature, (all) => all.some((d) => d.code === 'undefined'));

    expect(diagnostics.filter((d) => d.code === 'miswrittenInstant')).toEqual([]);
    expect(diagnostics.filter((d) => d.code === 'undefined')).toHaveLength(1);
    session.closeDocument(feature);
  });

  it('says nothing of an instant well written', async () => {
    session.open(feature, scenario('just now'));
    const diagnostics = await session.diagnostics(feature, (all) => !all.some((d) => d.code === 'miswrittenInstant' || d.code === 'undefined'));

    expect(diagnostics.filter((d) => d.code === 'miswrittenInstant' || d.code === 'undefined')).toEqual([]);
    session.closeDocument(feature);
  });

  it('tells over an instant the moment it names', async () => {
    session.open(feature, scenario('8 days ago'));
    const hover = await session.request<Hover>('textDocument/hover', { textDocument: { uri: feature }, position: { line: 4, character: valueStart + 2 } });
    const markdown = (hover.contents as { value: string }).value;

    expect(markdown.split('\n\n---\n\n')[0]).toBe('**8 days ago**: `8 days` before the scenario’s now, which its first step fixes. A Then compares a date with it within a second.');
    session.closeDocument(feature);
  });

  it('tells over now that a Then reads it as a date the When wrote', async () => {
    session.open(feature, scenario('now'));
    const hover = await session.request<Hover>('textDocument/hover', { textDocument: { uri: feature }, position: { line: 4, character: valueStart + 1 } });

    expect((hover.contents as { value: string }).value.split('\n\n---\n\n')[0]).toBe(
      '**now**: the scenario’s now, which its first step fixes. A Then reads it as a date written between the start of the first When and the check.',
    );
    session.closeDocument(feature);
  });

  it('offers the ways to write an instant when it completes the phrase', async () => {
    session.open(feature, 'Feature: Instants\n\n  Scenario: Instants\n    Given \n');
    const found = await session.request<CompletionItem[] | { items: CompletionItem[] }>('textDocument/completion', { textDocument: { uri: feature }, position: { line: 3, character: 10 } });
    const items = Array.isArray(found) ? found : found.items;
    const item = items.find((candidate) => candidate.label === '{customer} opened an account {openedAt:instant}');

    expect((item?.textEdit as { newText: string } | undefined)?.newText).toBe('${1:customer} opened an account ${2|8 days ago,in 2 hours,just now|}');
    session.closeDocument(feature);
  });
});

describe('the colour of the actors', () => {
  it('marks a named actor and an actor type, and leaves their colour to the IDE', async () => {
    const uri = inCustomers('test/integration/features/accounts/tokens.feature');
    session.open(uri, 'Feature: T\n\n  Scenario: T\n    Given Alice is a customer\n');
    const { data } = await session.request<SemanticTokens>('textDocument/semanticTokens/full', { textDocument: { uri } });

    // [line delta, start delta, length, type, modifiers]: Alice (namedActor), then customer (actorType), on line 3.
    expect(data).toEqual([3, 10, 5, 1, 0, 0, 11, 8, 0, 0]);
  });
});

describe('the lenses of a scenario', () => {
  it('names the use case a scenario tests, leading to it', async () => {
    const lenses = await session.request<CodeLens[]>('textDocument/codeLens', { textDocument: { uri: featureUri } });
    const onScenario = lenses.filter((lens) => lens.range.start.line === lineOf(FEATURE, 'Scenario: A customer deletes the account'));

    expect(onScenario.map((lens) => lens.command?.title)).toContain('▶ Delete my account');
    expect(onScenario.find((lens) => lens.command?.title === '▶ Delete my account')?.command).toEqual(
      expect.objectContaining({ command: 'semanticCucumber.reveal', arguments: [{ location: expect.objectContaining({ uri: inCustomers(USE_CASES) }) }] }),
    );
  });
});

describe('the quick fix of a step no definition reads', () => {
  it('opens the definition assistant on the step', async () => {
    const uri = inCustomers('test/integration/features/accounts/fix-draft.feature');
    session.open(uri, 'Feature: Fix\n\n  Scenario: Fix\n    Given nobody wrote this step\n');
    const diagnostics = await session.diagnostics(uri, (all) => all.some((d) => d.code === 'undefined'));
    const actions = await session.request<CodeAction[]>('textDocument/codeAction', {
      textDocument: { uri },
      range: diagnostics[0]!.range,
      context: { diagnostics: diagnostics as Diagnostic[] },
    });

    expect(actions.map((action) => [action.title, action.command?.command, action.command?.arguments])).toEqual([
      ['Create a definition for this step…', 'semanticCucumber.startWizard', [{ kind: 'definition', at: { uri, range: diagnostics[0]!.range } }]],
    ]);
  });
});

describe('the references of a use case', () => {
  it('lists the scenario steps that play it', async () => {
    const line = lineOf(USE_CASES, 'export const deleteAccount');
    const found = await session.request<Location[]>('textDocument/references', {
      textDocument: { uri: inCustomers(USE_CASES) },
      position: { line, character: 'export const '.length + 2 },
      context: { includeDeclaration: false },
    });

    expect(found.filter((location) => location.uri === featureUri).map((location) => location.range.start.line)).toEqual([DELETES, lineOf(FEATURE, 'When the visitor deletes the account')]);
  });
});

describe('the summary of a feature', () => {
  it('counts its semantic steps among those defined', async () => {
    const steps = onDisk.split('\n').filter((line) => /^\s+(Given|When|Then|And|But) /.test(line)).length;

    expect(await session.request('semanticCucumber/featureSummary', { uri: featureUri })).toEqual({
      text: `${steps}/${steps} semantic`,
      tooltip: `Of the ${steps} defined steps of this feature, ${steps} are semantic and 0 are plain Cucumber steps, not migrated yet.`,
    });
  });
});
