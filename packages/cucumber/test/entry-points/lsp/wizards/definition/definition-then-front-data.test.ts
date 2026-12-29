import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { definitionWizard } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../../../src/entry-points/lsp/protocol';
import type { WizardAnswers } from '../../../../../src/entry-points/lsp/wizards/wizard-walk';
import type { EditorProject } from '../../../../../src/entry-points/lsp/workspace/editor-project';
import { fixtureProject, type FixtureFile } from '../../fixture-project';

const PAGES: FixtureFile[] = [
  {
    path: 'semantics/pages/cart.page.ts',
    text: `
      import { UI } from '@semantic-cucumber/cucumber';
      export const CartPage = UI.page({ route: '/cart', access: 'public', description: 'The cart', elements: { total: UI.components.element(UI.by.css('.total')) } });
    `,
  },
  {
    path: 'semantics/init.ts',
    text: `
      import { initSemantics } from '@semantic-cucumber/cucumber';
      import { front } from '@semantic-cucumber/system';
      import { CartPage } from './pages/cart.page';
      initSemantics({ pages: [CartPage], infra: front({ baseUrl }) });
    `,
  },
  { path: 'steps/cart.steps.ts', text: `import { Then } from '@semantic-cucumber/cucumber';\n` },
];

const KEEPING: FixtureFile[] = [
  ...PAGES,
  {
    path: 'semantics/storage.ts',
    text: `
      import { storageKey, indexedStore, Systems } from '@semantic-cucumber/system';
      export const shopStorage = Systems.BrowserStorage.create({ name: 'storage:shop', area: 'localStorage', keys: { cart: storageKey('cart') } });
      export const notesDb = Systems.BrowserDatabase.create({ name: 'db:notes', databaseName: 'notes', stores: { notes: indexedStore('notes', { keyPath: 'id' }) } });
    `,
  },
  {
    path: 'semantics/systems/orders.ts',
    text: `
      import { Systems } from '@semantic-cucumber/system';
      export const orders = Systems.ExternalApi.create({ name: 'orders', operations: {} });
    `,
  },
];

const translate = createTranslator(CATALOGS.en, 'en');
const roots: string[] = [];
const projectOf = (files: FixtureFile[]) => {
  const fixture = fixtureProject(files, []);
  roots.push(fixture.root);
  return fixture;
};
afterAll(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

const thenOn = ({ root, project }: { root: string; project: EditorProject }, stepText: string) =>
  definitionWizard(project, { keyword: 'Then', stepText, introduced: new Map(), withDocString: false, feature: { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: S\n    Then ${stepText}\n`, line: 3 } }, translate);
const sections = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.map((section) => [section.label, section.options.map((option) => option.id)]) : []);
const ids = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);
const pinned = (step: WizardStep | undefined) => (step?.kind === 'choice' ? (step.pinned ?? []).map((option) => option.id) : []);
const written = (edit: unknown, file: string) => {
  const { changes, documentChanges } = edit as { changes?: Record<string, { newText: string }[]>; documentChanges?: { textDocument?: { uri: string }; edits?: { newText: string }[] }[] };
  return changes?.[uriOf(file)]?.[0]?.newText ?? documentChanges?.find((change) => change.textDocument?.uri === uriOf(file))?.edits?.[0]?.newText ?? '';
};

describe('a Then of a front that reads what the front keeps', () => {
  const keeping = projectOf(KEEPING);
  const STATE: WizardAnswers = [['operation', 'dataState'], ['occurrence', 'present']];

  it('is offered outside the screen, which is no check of the screen', () => {
    const first = thenOn(keeping, 'the cart is kept').walk([]).current;

    expect(sections(first)).toEqual([
      ['On the screen', ['appears', 'goneAway', 'pageShows', 'refused', 'browser']],
      ['Outside the screen', ['serviceCalled', 'messageSent', 'dataState']],
    ]);
  });

  it('asks which of the systems the front keeps its data in, and only those, a new one declared on the way', () => {
    const system = thenOn(keeping, 'the cart is kept').walk(STATE).current;

    expect(ids(system)).toEqual(['notesDb', 'shopStorage']);
    expect(pinned(system)).toEqual(['newSystem']);
  });

  it('reads a key of a storage or a store of a browser database, never the whole system', () => {
    expect(ids(thenOn(keeping, 'the cart is kept').walk([...STATE, ['system', 'shopStorage']]).current)).toEqual(['keys.cart']);
    expect(ids(thenOn(keeping, 'the cart is kept').walk([...STATE, ['system', 'notesDb']]).current)).toEqual(['stores.notes']);
  });

  it('writes the check of the key read as it stands, awaited as a front stores after the gesture', () => {
    const walk = thenOn(keeping, 'the cart is kept').walk([...STATE, ['system', 'shopStorage'], ['part', 'keys.cart'], ['written', 'asItStands'], ['more1', 'done'], ['file', 'steps/cart.steps.ts']]);

    expect(walk.preview?.code).toContain(").holdsIn(\n  shopStorage.keys.cart,\n  within('5s'),");
    expect(written(walk.result?.edit, path.join(keeping.root, 'steps/cart.steps.ts'))).toContain("import { shopStorage } from '../semantics/storage';");
  });

  it('writes that a key keeps nothing by beAbsent, and warns that the value of the step is not read', () => {
    const walk = thenOn(keeping, 'the cart "MUG" is not kept').walk([['operation', 'dataState'], ['occurrence', 'absent'], ['system', 'shopStorage'], ['part', 'keys.cart'], ['budget', 'immediately'], ['more1', 'done'], ['file', 'steps/cart.steps.ts']]);

    expect(walk.current?.id).toBeUndefined();
    expect(walk.preview?.code).toContain(').holdsIn(\n  shopStorage.keys.cart,\n  (cart) => cart.should.beAbsent(),\n);');
    expect(walk.warnings).toEqual(['The step gives {value}, which this check does not use: rewrite the step, or check what it says.']);
  });

  it('leaves to write which rows a store does not hold, the value of the step received to tell them by', () => {
    const walk = thenOn(keeping, 'the note "MUG" is not kept').walk([['operation', 'dataState'], ['occurrence', 'absent'], ['system', 'notesDb'], ['part', 'stores.notes'], ['budget', 'immediately'], ['more1', 'done'], ['file', 'steps/cart.steps.ts']]);

    expect(walk.current?.id).toBeUndefined();
    expect(walk.preview?.code).toContain(').holdsIn(\n  notesDb.stores.notes,\n  (notes, { value }) => notes.where({  }).should.beEmpty(),\n);');
    expect(walk.warnings).toBeUndefined();
  });

  it('leaves to write which cookies the browser does not hold', () => {
    const walk = thenOn(keeping, 'the cookie "session" is gone').walk([['operation', 'technical'], ['check', 'holdsIn'], ['occurrence', 'absent'], ['page', 'Browser'], ['element', 'cookies'], ['budget', 'immediately'], ['more1', 'done'], ['file', 'steps/cart.steps.ts']]);

    expect(walk.current?.id).toBeUndefined();
    expect(walk.preview?.code).toContain(').holdsIn(\n  Browser.cookies,\n  (cookies, { value }) => cookies.where({  }).should.beEmpty(),\n);');
  });

  it('writes one callback for the key read as it stands, which receives what the browser keeps', () => {
    const walk = thenOn(keeping, 'the cart keeps "MUG"').walk([...STATE, ['system', 'shopStorage'], ['part', 'keys.cart'], ['written', 'asItStands'], ['more1', 'done'], ['file', 'steps/cart.steps.ts']]);

    expect(walk.preview?.code).toContain(").holdsIn(\n  shopStorage.keys.cart,\n  within('5s'),\n  (cart, { value }) => {\n    \n  },\n);");
  });

  it('offers them too to the check of a state asked by its name, beside the pages and the browser', () => {
    const page = thenOn(keeping, 'the cart is kept').walk([['operation', 'technical'], ['check', 'holdsIn'], ['occurrence', 'present']]).current;
    const key = thenOn(keeping, 'the cart is kept').walk([['operation', 'technical'], ['check', 'holdsIn'], ['occurrence', 'present'], ['page', 'shopStorage']]).current;

    expect(sections(page)).toEqual([
      [undefined, ['Browser', 'CartPage']],
      ['What the front keeps', ['notesDb', 'shopStorage']],
    ]);
    expect(ids(key)).toEqual(['keys.cart']);
  });

  it('writes the check of the key chosen that way, the storage imported from its file', () => {
    const walk = thenOn(keeping, 'the cart is kept').walk([['operation', 'technical'], ['check', 'holdsIn'], ['occurrence', 'present'], ['page', 'shopStorage'], ['part', 'keys.cart'], ['written', 'asItStands'], ['more1', 'done'], ['file', 'steps/cart.steps.ts']]);
    const steps = written(walk.result?.edit, path.join(keeping.root, 'steps/cart.steps.ts'));

    expect(steps).toContain(").holdsIn(\n  shopStorage.keys.cart,\n  within('5s'),");
    expect(steps).toContain("import { shopStorage } from '../semantics/storage';");
  });
});

// A .holdsIn proves no write, a Given being able to pose the same value: the assistant asks which the step means.
describe('a Then of a front that checks what the use case wrote in what the front keeps', () => {
  const keeping = projectOf(KEEPING);
  const KEY: WizardAnswers = [['operation', 'dataState'], ['occurrence', 'present'], ['system', 'shopStorage'], ['part', 'keys.cart']];
  const suggested = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.filter((option) => option.suggested).map((option) => option.id)) : []);

  it('asks, once the key is chosen, whether the use case wrote it, suggesting that it did', () => {
    const asked = thenOn(keeping, 'the cart keeps the lamp').walk(KEY).current;

    expect(asked).toMatchObject({ id: 'written', question: 'Did the use case write it?' });
    expect(ids(asked)).toEqual(['byTheAction', 'asItStands']);
    expect(suggested(asked)).toEqual(['byTheAction']);
  });

  it('suggests a state left as it was when the step says it still is', () => {
    expect(suggested(thenOn(keeping, 'the cart still keeps the lamp').walk(KEY).current)).toEqual(['asItStands']);
  });

  it('writes .changedIn for what the use case wrote, its callback receiving what the key keeps as the one of .holdsIn does', () => {
    const walk = thenOn(keeping, 'the cart keeps the lamp').walk([...KEY, ['written', 'byTheAction'], ['more1', 'done'], ['file', 'steps/cart.steps.ts']]);

    expect(walk.preview?.code).toBe(["Then.Fact(", "  'the cart keeps the lamp',", ').changedIn(', '  shopStorage.keys.cart,', "  within('5s'),", '  (cart) => {', '    ', '  },', ');'].join('\n'));
  });

  it('asks it of a store of a browser database, of a key reached by its name, and of a storage declared on the way', () => {
    const store = thenOn(keeping, 'a note is kept').walk([['operation', 'dataState'], ['occurrence', 'present'], ['system', 'notesDb'], ['part', 'stores.notes']]).current;
    const byName = thenOn(keeping, 'the cart is kept').walk([['operation', 'technical'], ['check', 'holdsIn'], ['occurrence', 'present'], ['page', 'shopStorage'], ['part', 'keys.cart']]).current;
    const declared = thenOn(projectOf(PAGES), 'the cart is kept').walk([['operation', 'dataState'], ['occurrence', 'present'], ['system', 'newSystem'], ['systemName1', 'shopStorage'], ['area1', 'localStorage'], ['storageKey1', 'cart']]).current;

    expect([store, byName, declared].map((step) => step?.id)).toEqual(['written', 'written', 'written']);
  });

  it('does not ask it of what is not there, nor of what the browser itself holds', () => {
    const absent = thenOn(keeping, 'the cart is empty').walk([['operation', 'dataState'], ['occurrence', 'absent'], ['system', 'shopStorage'], ['part', 'keys.cart']]).current;
    const route = thenOn(keeping, 'the customer lands on the cart').walk([['operation', 'browser'], ['browser', 'route']]).current;

    expect(absent?.id).not.toBe('written');
    expect(route?.id).not.toBe('written');
  });
});

describe('a Then of a front that declares nothing it keeps yet', () => {
  const bare = projectOf(PAGES);
  const NEW: WizardAnswers = [['operation', 'dataState'], ['occurrence', 'present'], ['system', 'newSystem']];

  it('is offered all the same, the storage it reads declared on the way', () => {
    expect(ids(thenOn(bare, 'the cart is kept').walk([]).current)).toContain('dataState');
    expect(thenOn(bare, 'the cart is kept').walk(NEW).current).toMatchObject({ id: 'systemName1' });
  });

  it('asks where the browser keeps it, then under which key', () => {
    const area = thenOn(bare, 'the cart is kept').walk([...NEW, ['systemName1', 'shopStorage']]).current;
    const storageKey = thenOn(bare, 'the cart is kept').walk([...NEW, ['systemName1', 'shopStorage'], ['area1', 'localStorage']]).current;

    expect(area).toMatchObject({ id: 'area1' });
    expect(ids(area)).toEqual(['localStorage', 'sessionStorage', 'cookies']);
    expect(storageKey).toMatchObject({ id: 'storageKey1', kind: 'text' });
  });

  it('declares the storage with its key, and checks the key', () => {
    const answers: WizardAnswers = [...NEW, ['systemName1', 'shopStorage'], ['area1', 'localStorage'], ['storageKey1', 'saved-for-later'], ['written', 'asItStands'], ['more1', 'done'], ['file', 'steps/cart.steps.ts']];
    const walk = thenOn(bare, 'the cart is kept').walk(answers);

    expect(written(walk.result?.edit, path.join(bare.root, 'semantics/systems/shop-storage.ts'))).toBe(
      [
        "import { storageKey, Systems } from '@semantic-cucumber/system';",
        '',
        'export const shopStorage = Systems.BrowserStorage.create({',
        "  name: 'storage:shop-storage',",
        "  area: 'localStorage',",
        "  keys: { savedForLater: storageKey('saved-for-later') },",
        '});',
        '',
      ].join('\n'),
    );
    expect(written(walk.result?.edit, path.join(bare.root, 'steps/cart.steps.ts'))).toContain(".holdsIn(\n  shopStorage.keys.savedForLater,\n  within('5s'),");
  });

  it('keeps a cookie as text, the value a cookie holds being seldom JSON', () => {
    const answers: WizardAnswers = [...NEW, ['systemName1', 'shopCookies'], ['area1', 'cookies'], ['storageKey1', 'delivery-offer'], ['written', 'asItStands'], ['more1', 'done'], ['file', 'steps/cart.steps.ts']];

    expect(written(thenOn(bare, 'the cart is kept').walk(answers).result?.edit, path.join(bare.root, 'semantics/systems/shop-cookies.ts'))).toContain("keys: { deliveryOffer: storageKey('delivery-offer', { format: 'text' }) },");
  });
});
