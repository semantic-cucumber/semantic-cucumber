import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { runGenerate } from '../../../../src/entry-points/cli/generate/command';
import { FRONT_INIT_SOURCE, INIT_SOURCE, projectWith, scriptedPrompter } from './fixtures';

const translate = createTranslator(CATALOGS.en, 'en');

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { console: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) }, out, err };
}

const initOf = (root: string) => fs.readFileSync(path.join(root, 'semantics/init.ts'), 'utf8');

describe('semantic-cucumber generate actor', () => {
  it('writes the class of an actor of a nature and lists it in init.ts', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });

    expect(await runGenerate(['actor', 'customer', '--kind', 'Human'], capture().console, { translate, cwd: root })).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantics/actors/customer.actor.ts'), 'utf8')).toContain('export class Customer extends Actors.Human {}');
    expect(initOf(root)).toContain('actors: { customer: Customer },');
    expect(initOf(root)).toContain("import { Customer } from './actors/customer.actor';");
  });

  it('lists an anonymous visitor in init.ts as the library declares it, with no file of its own', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(await runGenerate(['actor', 'visitor', '--kind', 'Anonymous'], console, { translate, cwd: root })).toBe(0);

    expect(initOf(root)).toContain('actors: { visitor: Actors.Anonymous },');
    expect(initOf(root)).toContain("import { Actors, initSemantics } from '@semantic-cucumber/cucumber';");
    expect(fs.existsSync(path.join(root, 'semantics/actors'))).toBe(false);
    expect(out.join('\n')).not.toContain('visitor.actor.ts');
  });

  it('declares several anonymous actors under their own names', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });

    await runGenerate(['actor', 'visitor', '--kind', 'Anonymous'], capture().console, { translate, cwd: root });
    await runGenerate(['actor', 'guest', '--kind', 'Anonymous'], capture().console, { translate, cwd: root });

    expect(initOf(root)).toContain('actors: { visitor: Actors.Anonymous, guest: Actors.Anonymous },');
  });

  it('asks the nature in a terminal when the command line leaves it out', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const prompter = scriptedPrompter(['Anonymous']);

    expect(await runGenerate(['actor', 'visitor'], capture().console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    expect(prompter.asked).toEqual([translate('generate.ask.actorKind')]);
    expect(initOf(root)).toContain('visitor: Actors.Anonymous');
  });

  it('refuses a nature it does not know, naming the ones it does', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, err } = capture();

    expect(await runGenerate(['actor', 'visitor', '--kind', 'Guest'], console, { translate, cwd: root })).toBe(2);

    expect(err.join('\n')).toContain('Anonymous');
    expect(initOf(root)).toBe(INIT_SOURCE);
  });

  // A second customer left an orphan class and a second import of Customer: init.ts compiled no more, and nothing said so.
  it('refuses an actor already declared under that name, and writes nothing', async () => {
    const declared = INIT_SOURCE.replace('actors: {},', 'actors: { customer: Customer },').replace(
      "import { back }",
      "import { Customer } from './actors';\nimport { back }",
    );
    const root = projectWith({ 'semantics/init.ts': declared });
    const { console, err } = capture();

    expect(await runGenerate(['actor', 'customer', '--kind', 'Human'], console, { translate, cwd: root })).toBe(2);
    expect(await runGenerate(['actor', 'customer', '--kind', 'Anonymous'], console, { translate, cwd: root })).toBe(2);

    expect(err.join('\n')).toContain('customer is already declared in semantics/init.ts');
    expect(initOf(root)).toBe(declared);
    expect(fs.existsSync(path.join(root, 'semantics/actors/customer.actor.ts'))).toBe(false);
  });

  it('starts init.ts on a project that has none', async () => {
    const root = projectWith({});

    expect(
      await runGenerate(['actor', 'visitor', '--kind', 'Anonymous', '--infra', 'front', '--base-url', 'http://localhost:4200'], capture().console, {
        translate,
        cwd: root,
      }),
    ).toBe(0);

    expect(initOf(root)).toContain('actors: { visitor: Actors.Anonymous }');
  });
});

describe('semantic-cucumber generate use-case, which declares no actor', () => {
  const PLACE_ORDER = ['use-case', '--description', 'Place an order', '--route', 'POST /orders', '--access', 'authenticated'];

  it('writes the use case of a project without actor, then says how to declare one', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(await runGenerate(PLACE_ORDER, console, { translate, cwd: root })).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantics/use-cases.ts'), 'utf8')).toContain('export const placeOrder = UseCases.create({');
    expect(out.join('\n')).toContain('semantic-cucumber generate actor <name> --kind <nature>');
    expect(fs.existsSync(path.join(root, 'semantics/actors'))).toBe(false);
  });

  it('counts an anonymous visitor as an actor, and so says nothing of a missing one', async () => {
    const withVisitor = INIT_SOURCE.replace('actors: {},', 'actors: { visitor: Actors.Anonymous },').replace(
      "import { initSemantics }",
      'import { Actors, initSemantics }',
    );
    const root = projectWith({ 'semantics/init.ts': withVisitor });
    const { console, out } = capture();

    expect(await runGenerate(PLACE_ORDER, console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).not.toContain('generate actor');
  });

  it('says nothing of actors for a use case an event starts, which no actor plays', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(
      await runGenerate(['use-case', '--description', 'Ship an order', '--new-message', 'shop:orders:OrderPlaced'], console, { translate, cwd: root }),
    ).toBe(0);

    expect(out.join('\n')).not.toContain('generate actor');
  });

  it('starts init.ts on a project that has none, with no actor in it', async () => {
    const root = projectWith({});

    expect(await runGenerate([...PLACE_ORDER, '--infra', 'back', '--base-url', 'http://localhost:3000'], capture().console, { translate, cwd: root })).toBe(0);

    expect(initOf(root)).toContain('initSemantics({');
    expect(fs.existsSync(path.join(root, 'semantics/use-cases.ts'))).toBe(true);
  });

  it('asks no actor in a terminal', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const prompter = scriptedPrompter(['placeOrder']);

    expect(await runGenerate(PLACE_ORDER, capture().console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    expect(prompter.asked.filter((question) => /actor/i.test(question))).toEqual([]);
  });
});

describe('semantic-cucumber generate actor, on a front', () => {
  it('writes an actor of the front, its class importing the actors of the front', async () => {
    const root = projectWith({ 'semantics/init.ts': FRONT_INIT_SOURCE });

    expect(await runGenerate(['actor', 'customer', '--kind', 'Human'], capture().console, { translate, cwd: root })).toBe(0);
    expect(await runGenerate(['actor', 'visitor', '--kind', 'Anonymous'], capture().console, { translate, cwd: root })).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantics/actors/customer.actor.ts'), 'utf8')).toContain("import { Actors } from '@semantic-cucumber/cucumber/front';");
    expect(initOf(root)).toContain("import { initSemantics } from '@semantic-cucumber/cucumber';\nimport { Actors } from '@semantic-cucumber/cucumber/front';");
  });

  it('refuses the nature of a machine, naming those a front has', async () => {
    const root = projectWith({ 'semantics/init.ts': FRONT_INIT_SOURCE });
    const { console, err } = capture();

    expect(await runGenerate(['actor', 'billing', '--kind', 'Service'], console, { translate, cwd: root })).toBe(2);

    expect(err.join('\n')).toContain('Human, Anonymous');
    expect(err.join('\n')).not.toContain('Cron');
  });

  it('refuses it as well in a suite the same command starts', async () => {
    const root = projectWith({ 'package.json': '{}', 'semantics/.gitkeep': '' });
    const { console, err } = capture();

    expect(await runGenerate(['actor', 'billing', '--kind', 'Service', '--infra', 'front', '--base-url', 'http://localhost:4200'], console, { translate, cwd: root })).toBe(2);

    expect(err.join('\n')).toContain('Human, Anonymous');
  });

  it('starts a front with an actor of the front', async () => {
    const root = projectWith({ 'package.json': '{}', 'semantics/.gitkeep': '' });

    expect(await runGenerate(['actor', 'customer', '--kind', 'Human', '--infra', 'front', '--base-url', 'http://localhost:4200'], capture().console, { translate, cwd: root })).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantics/actors/customer.actor.ts'), 'utf8')).toContain("from '@semantic-cucumber/cucumber/front';");
  });

  it('asks only for the natures a front has', async () => {
    const root = projectWith({ 'semantics/init.ts': FRONT_INIT_SOURCE });
    const offered: string[][] = [];
    const prompter = scriptedPrompter(['Human']);
    const select: typeof prompter.select = async (message, choices) => {
      offered.push(choices.map((choice) => choice.name));
      return prompter.select(message, choices);
    };

    await runGenerate(['actor', 'customer'], capture().console, { translate, cwd: root, prompter: async () => ({ ...prompter, select }) });

    expect(offered).toEqual([['Human', 'Anonymous']]);
  });

  const UNREAD_INIT = FRONT_INIT_SOURCE.replace(/infra: .*/, 'infra: infraOfTheTeam(),');

  it('asks what the suite is when its infra does not tell, rather than writing the actor of a back', async () => {
    const root = projectWith({ 'semantics/init.ts': UNREAD_INIT });
    const prompter = scriptedPrompter(['front', 'Human']);

    expect(await runGenerate(['actor', 'customer'], capture().console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    expect(prompter.asked).toEqual([translate('generate.ask.infraUnread'), translate('generate.ask.actorKind')]);
    expect(fs.readFileSync(path.join(root, 'semantics/actors/customer.actor.ts'), 'utf8')).toContain("from '@semantic-cucumber/cucumber/front';");
  });

  it('takes it from --infra out of a terminal, and names the option when it is missing', async () => {
    const root = projectWith({ 'semantics/init.ts': UNREAD_INIT });
    const { console, err } = capture();

    expect(await runGenerate(['actor', 'customer', '--kind', 'Human'], console, { translate, cwd: root })).toBe(2);
    expect(err.join('\n')).toContain('--infra');
    expect(fs.existsSync(path.join(root, 'semantics/actors'))).toBe(false);

    expect(await runGenerate(['actor', 'visitor', '--kind', 'Anonymous', '--infra', 'front'], console, { translate, cwd: root })).toBe(0);
    expect(initOf(root)).toContain("import { Actors } from '@semantic-cucumber/cucumber/front';");
  });
});
