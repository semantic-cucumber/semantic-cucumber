import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { hoverAt } from '../../../src/entry-points/lsp/language-features/hover';
import { fixtureProject, SOURCES, type FixtureFile } from './fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');

const SHIPPING: FixtureFile = {
  path: 'semantics/domains/shipping/use-cases.ts',
  text: `
    import { Messages, UseCases } from '@semantic-cucumber/cucumber';
    export const stopShipment = UseCases.create({
      description: 'Stop the shipment of a cancelled order',
      message: Messages.create<{ orderId: string }>({ topic: 'orders', name: 'OrderCancelled' }),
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

  Background:
    When orders cancels the order "o-0"

  Scenario: An order cancelled is not shipped
    When orders cancels the order "o-1"
`,
};

const { root, project } = fixtureProject([...SOURCES, SHIPPING, RECEIVING], [CANCELLED]);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
const feature = path.join(root, CANCELLED.path);
const useCaseLine = () => fs.readFileSync(path.join(root, SHIPPING.path), 'utf8').split('\n').findIndex((line) => line.includes('export const stopShipment')) + 1;
const linkToTheUseCase = () => `(file://${path.join(root, SHIPPING.path)}#L${useCaseLine()})`;

function hoverOver(text: string, stepText: string): string[] {
  const line = text.split('\n').findIndex((written) => written.includes(stepText));
  const markdown = hoverAt(project, feature, text, project.stepsOf(feature, text), line, text.split('\n')[line]!.indexOf('orders') + 2, translate, () => false) ?? '';
  return markdown.split('\n\n').filter((part) => !part.startsWith('Defined in'));
}

describe('hovering a When that receives an event its use case declares in its message entry', () => {
  const expected = () => [
    `**Use case [Stop the shipment of a cancelled order]${linkToTheUseCase()}, triggered by OrderCancelled**`,
    `📨 \`OrderCancelled\` · [stopShipment]${linkToTheUseCase()} · \`orders\``,
  ];

  it('names in its title the use case the feature says the event triggers, then the event, linked to the use case that declares it', () => {
    expect(hoverOver(CANCELLED.text, '"o-1"')).toEqual(expected());
  });

  it('reads the use case of the scenario as the author is typing it, a line added above moving nothing', () => {
    const typed = CANCELLED.text.replace('  Scenario:', '  # being written\n  Scenario:');

    expect(hoverOver(typed, '"o-1"')).toEqual(expected());
  });

  it('reads in a Background the use cases the scenarios it opens trigger', () => {
    expect(hoverOver(CANCELLED.text, '"o-0"')).toEqual(expected());
  });
});
