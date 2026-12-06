import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { definitionWizard, type DefinitionKeyword } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import { fixtureProject, type FixtureFile } from '../../fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const roots: string[] = [];

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

function wizardOn(sources: readonly FixtureFile[], keyword: DefinitionKeyword, stepText: string) {
  const { root, project } = fixtureProject(sources, []);
  roots.push(root);
  const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: First\n    ${keyword} ${stepText}\n`, line: 3 };
  return { root, wizard: definitionWizard(project, { keyword, stepText, introduced: new Map(), withDocString: false, feature }, translate) };
}

const ACTORS: FixtureFile = { path: 'semantics/actors.ts', text: "import { Actors } from '@semantic-cucumber/cucumber';\nexport class Customer extends Actors.Human {}\n" };
const INIT: FixtureFile = { path: 'semantics/init.ts', text: "import { initSemantics } from '@semantic-cucumber/cucumber';\nimport { Customer } from './actors';\ninitSemantics({ actors: { customer: Customer } });\n" };

describe('the first definition of a project init has just set up', () => {
  const created = (edit: unknown) => (edit as { documentChanges?: { kind?: string; uri?: string }[] }).documentChanges?.filter((change) => change.kind === 'create').map((change) => change.uri) ?? [];

  it('goes to steps/, beside semantics/, though no steps file is there yet to say so', () => {
    const { root, wizard } = wizardOn([ACTORS, INIT], 'Then', 'the order is answered');
    const naming = wizard.walk([['operation', 'Result'], ['file', 'new']]).current;
    const done = wizard.walk([['operation', 'Result'], ['file', 'new'], ['fileName', 'order.steps.ts']]);

    expect(naming).toMatchObject({ id: 'fileName', hint: expect.stringContaining('steps') });
    expect(created(done.result?.edit)).toEqual([uriOf(path.join(root, 'steps/order.steps.ts'))]);
  });

  it('goes to steps/ under the suite wherever initSemantics is called: that is where a run looks for definitions', () => {
    const nested: FixtureFile = { path: 'semantics/setup/init.ts', text: INIT.text.replace('./actors', '../actors') };
    const atTheRoot: FixtureFile = { path: 'init.ts', text: INIT.text.replace('./actors', './semantics/actors') };
    const writtenWith = (init: FixtureFile) => {
      const { root, wizard } = wizardOn([ACTORS, init], 'Then', 'the order is answered');
      return created(wizard.walk([['operation', 'Result'], ['file', 'new'], ['fileName', 'order.steps.ts']]).result?.edit).map((uri) => uri?.replace(uriOf(root), ''));
    };

    expect(writtenWith(nested)).toEqual(['/steps/order.steps.ts']);
    expect(writtenWith(atTheRoot)).toEqual(['/steps/order.steps.ts']);
  });

  it('still goes beside the steps files a project already has, wherever they are', () => {
    const elsewhere: FixtureFile = { path: 'definitions/cart.steps.ts', text: "import { Then } from '@semantic-cucumber/cucumber';\nThen.Result('the cart is answered', () => {});\n" };
    const { root, wizard } = wizardOn([ACTORS, INIT, elsewhere], 'Then', 'the order is answered');
    const done = wizard.walk([['operation', 'Result'], ['file', 'new'], ['fileName', 'order.steps.ts']]);

    expect(created(done.result?.edit)).toEqual([uriOf(path.join(root, 'definitions/order.steps.ts'))]);
  });
});

describe('a new type of actor in a project that calls no initSemantics yet', () => {
  it('says so as soon as the type is chosen, before anything is asked about it, and what sets the project up', () => {
    const { wizard } = wizardOn([ACTORS], 'When', 'a courier delivers the parcel');
    const chosen = wizard.walk([['operation', 'ActorPerforms'], ['newActorType', 'courier']]).current;

    expect(chosen).toMatchObject({
      kind: 'blocked',
      question: 'The project declares no actors in initSemantics yet.',
      hint: 'Run semantic-cucumber init, which writes it, then come back: the new type is registered there.',
    });
  });
});
