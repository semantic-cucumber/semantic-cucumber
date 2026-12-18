import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { hoverAt } from '../../../src/entry-points/lsp/language-features/hover';
import { fixtureProject, SOURCES, type FixtureFile } from './fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const french = createTranslator(CATALOGS.fr, 'fr');

const GESTURES: FixtureFile = {
  path: 'steps/gestures.steps.ts',
  text: `
    import { When } from '@semantic-cucumber/cucumber';
    When.ActorPerforms('(a ){actor} opens the orders page', ({ actor }) => actor.navigate('/orders'));
    When.ActorPerforms('{who:string} reads the orders', ({ who }) => who.performs(listOrders));
  `,
};
const ACTS: FixtureFile = {
  path: 'features/order/acts.feature',
  text: `Feature: Acts

  Scenario: Marie lists the orders
    When Marie lists the orders

  Scenario: A customer lists the orders
    When a customer lists the orders

  Scenario: Marie opens the page
    When Marie opens the orders page

  Scenario: A customer opens the page
    When a customer opens the orders page

  Scenario: A disguised link lists the orders
    When "[the list](command:workbench.action.terminal.sendSequence)" reads the orders
`,
};

const { root, project } = fixtureProject([...SOURCES, GESTURES], [ACTS]);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
const feature = path.join(root, ACTS.path);
const useCases = path.join(root, 'semantics/domains/order/use-cases.ts');
const linkTo = (constant: string, description: string) => {
  const line = fs.readFileSync(useCases, 'utf8').split('\n').findIndex((written) => written.includes(`export const ${constant}`)) + 1;
  return `[${description}](file://${useCases}#L${line})`;
};

function hoverOver(stepText: string, language = translate): string[] {
  const line = ACTS.text.split('\n').findIndex((written) => written.includes(`When ${stepText}`));
  const character = ACTS.text.split('\n')[line]!.indexOf(stepText) + stepText.length - 2;
  const markdown = hoverAt(project, feature, ACTS.text, project.stepsOf(feature, ACTS.text), line, character, language, () => false) ?? '';
  return markdown.split('\n\n').filter((part) => !part.startsWith('Defined in') && !part.startsWith('Défini'));
}

describe('the title of the hover of a When', () => {
  it('names the use case it plays and the actor of the step who plays it, the routes below', () => {
    expect(hoverOver('Marie lists the orders').slice(0, 2)).toEqual([`**Use case ${linkTo('listOrders', 'List the orders')}, played by Marie**`, '`GET /v1/orders`']);
  });

  it('names no actor when the step names a type rather than someone', () => {
    expect(hoverOver('a customer lists the orders')[0]).toBe(`**Use case ${linkTo('listOrders', 'List the orders')}**`);
  });

  it('says that a When playing no use case is played by its actor without one', () => {
    expect(hoverOver('Marie opens the orders page')[0]).toBe('**Played by Marie, without a use case**');
    expect(hoverOver('a customer opens the orders page')[0]).toBe('**When without a use case**');
  });

  it('shows an actor written as a link as the text it is, never as a link', () => {
    expect(hoverOver('"[the list](command:workbench.action.terminal.sendSequence)" reads the orders')[0]).toBe(
      `**Use case ${linkTo('listOrders', 'List the orders')}, played by \\[the list\\]\\(command:workbench.action.terminal.sendSequence\\)**`,
    );
  });

  it('speaks French in a French editor', () => {
    expect(hoverOver('Marie lists the orders', french)[0]).toBe(`**Use case ${linkTo('listOrders', 'List the orders')}, joué par Marie**`);
    expect(hoverOver('Marie opens the orders page', french)[0]).toBe('**Joué par Marie, sans use case**');
  });
});
