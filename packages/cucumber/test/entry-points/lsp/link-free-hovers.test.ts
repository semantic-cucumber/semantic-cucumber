import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { hoverAt } from '../../../src/entry-points/lsp/language-features/hover';
import { FEATURES, fixtureProject, SOURCES, type FixtureFile } from './fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');

// The editor runs a command: link on click, so a project text written as one must reach the hover as plain text.
const TRAP = '[x](command:evil)';

const TRAPPED_SOURCES: FixtureFile[] = SOURCES.map((file) => ({
  ...file,
  text: file.text
    .replace("description: 'List the orders'", `description: 'List the orders ${TRAP}'`)
    .replace("path: '/v1/orders' }", `path: '/v1/orders/${TRAP}' }`)
    .replace("name: 'db:order'", `name: 'db:order${TRAP}'`)
    .replace(`"the customer's account"`, `"the customer's account ${TRAP}"`),
}));
const SIBLING: FixtureFile = {
  path: 'steps/sibling.steps.ts',
  text: `
    import { Given } from '@semantic-cucumber/cucumber';
    Given.Fact('${TRAP} is set', orderDb.tables.order, () => {});
  `,
};
const SHIPPING: FixtureFile = {
  path: 'semantics/domains/shipping/use-cases.ts',
  text: `
    import { Messages, UseCases } from '@semantic-cucumber/cucumber';
    export const stopShipment = UseCases.create({
      description: 'Stop the shipment ${TRAP}',
      message: Messages.create<{ orderId: string }>({ topic: 'orders${TRAP}', name: 'OrderCancelled${TRAP}' }),
    });
  `,
};
const RECEIVING: FixtureFile = {
  path: 'steps/shipping.steps.ts',
  text: `
    import { When } from '@semantic-cucumber/cucumber';
    import { stopShipment } from '../semantics/domains/shipping/use-cases';
    When.MessageReceived('orders cancels the order {orderId:string}', (incoming, { orderId }) => incoming.deliver(stopShipment.message, { orderId }));
  `,
};
const CANCELLED: FixtureFile = {
  path: 'features/shipping/cancelled.feature',
  text: `@use-case:stopShipment
Feature: Cancelled orders

  Scenario: An order cancelled is not shipped
    When orders cancels the order "o-1"
`,
};

const { root, project } = fixtureProject([...TRAPPED_SOURCES, SIBLING, SHIPPING, RECEIVING], [...FEATURES, CANCELLED]);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function hoversOf(feature: FixtureFile): string[] {
  const file = path.join(root, feature.path);
  const text = fs.readFileSync(file, 'utf8');
  const steps = project.stepsOf(file, text);
  return steps.map((step) => hoverAt(project, file, text, steps, step.line, step.textStart + 1, translate, () => true) ?? '');
}

function outsideCodeSpans(markdown: string): string {
  return markdown.replace(/(`+)[\s\S]*?\1/g, '');
}

function linkTargets(markdown: string): string[] {
  return [...outsideCodeSpans(markdown).matchAll(/(?<!\\)\]\(([^)]*)\)/g)].map((match) => match[1]!);
}

describe('the hovers of a feature, when the project writes a text as a link', () => {
  const hovers = [...FEATURES, CANCELLED].flatMap(hoversOf);

  it('show every trapped text the project wrote', () => {
    const shown = hovers.join('\n');
    expect(shown).toContain('List the orders \\[x\\]\\(command:evil\\)');
    expect(shown).toContain(`/v1/orders/${TRAP}`);
    expect(shown).toContain(`db:order${TRAP}`);
    expect(shown).toContain('\\[x\\]\\(command:evil\\) is set');
    expect(shown).toContain('Stop the shipment \\[x\\]\\(command:evil\\)');
    expect(shown).toContain(`orders${TRAP}`);
    expect(shown).toContain(`OrderCancelled${TRAP}`);
    expect(shown).toContain("the customer's account \\[x\\]\\(command:evil\\)");
  });

  it('link to files of the project and to the wizard of the library only', () => {
    const libraryLink = (target: string) => target.startsWith('file://') || target.startsWith('command:semanticCucumber.startWizard?');
    expect(hovers.flatMap(linkTargets).filter((target) => !libraryLink(target))).toEqual([]);
  });

  it('never leave a trapped text as written outside a code span', () => {
    expect(hovers.filter((hover) => outsideCodeSpans(hover).includes(TRAP))).toEqual([]);
  });
});
