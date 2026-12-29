import { defineParameterType, Given, supportCodeLibraryBuilder } from '@cucumber/cucumber';
import { ParameterTypeRegistry } from '@cucumber/cucumber-expressions';
import { describe, expect, it } from 'vitest';
import { Actor } from '../../../src/runtime/actors/actor';
import { ActorTypeRegistry } from '../../../src/runtime/actors/actor-registry';
import { actorsOf } from '../../../src/runtime/actors/actor-parameter';
import { cucumberRegistry } from '../../../src/runtime/steps/cucumber-parameter-types';
import { parsePhrase } from '../../../src/vocabulary/steps/phrase';
import {
  atCucumberBoundary,
  compilingBeforeFinalize,
  lastRegistered,
  namedArgument,
  phraseOf,
  PhraseCompilation,
  PhraseStep,
  type StepInput,
} from '../../../src/runtime/steps/phrase-step';
import { chainedSlotTypes, cucumberSlotTypes } from '../../../src/vocabulary/slots/slot-types';
import { runAsCucumber } from './play-step';
import { librarySlotTypes } from '../../../src/runtime/actors/actor-slot-types';

class Customer extends Actor {}

function catalogWith(registry: unknown, types = new ActorTypeRegistry()) {
  return chainedSlotTypes(librarySlotTypes({ types, enter: (world) => actorsOf(world, types) }), cucumberSlotTypes(registry));
}

describe('atCucumberBoundary', () => {
  function compiledStep(phrase: string) {
    const step = new PhraseStep(parsePhrase(phrase), 'Then.Result');
    step.compile(catalogWith(new ParameterTypeRegistry()));
    return step;
  }

  it('declares to Cucumber an arity of captures + 1, valid with or without an attachment', async () => {
    const seen: StepInput[] = [];
    const boundary = atCucumberBoundary(compiledStep('{count:int} items'), (input) => {
      seen.push({ values: input.values, ...(input.docString === undefined ? {} : { docString: input.docString }) });
      input.attachmentRead?.();
    });

    expect(boundary.length).toBe(2);
    await runAsCucumber(boundary, ['3'], {});
    await runAsCucumber(boundary, ['4', 'free text'], {});

    expect(seen).toEqual([{ values: { count: 3 } }, { values: { count: 4 }, docString: 'free text' }]);
  });

  it('returns the body result in callback style, for skipped and pending', async () => {
    const boundary = atCucumberBoundary(compiledStep('a pending step'), () => 'pending');

    await expect(runAsCucumber(boundary, [], {})).resolves.toBe('pending');
  });

  it('refuses to run before its phrase is compiled', async () => {
    const step = new PhraseStep(parsePhrase('{count:int} items'), 'Then.Result');

    await expect(runAsCucumber(atCucumberBoundary(step, () => undefined), ['3'], {})).rejects.toThrow(/before its phrase is compiled/);
  });
});

describe('namedArgument', () => {
  it('puts in the object only what the Gherkin says', () => {
    expect(namedArgument({ values: { order: 'o1' } })).toEqual({ order: 'o1' });
    expect(namedArgument({ values: {}, table: 't' })).toEqual({ table: 't' });
  });
});

describe('deferred compilation inside Cucumber', () => {
  // Pins Cucumber's private records and its `finalize`: if a release moves them, this fails first.
  it('compiles the phrase just before finalize, with a suite type declared after the step', () => {
    supportCodeLibraryBuilder.reset(process.cwd(), () => 'id');
    const compilation = new PhraseCompilation();
    const types = new ActorTypeRegistry();
    compilingBeforeFinalize(supportCodeLibraryBuilder, compilation, () => catalogWith(cucumberRegistry(supportCodeLibraryBuilder), types));

    const phrase = '{customer} counts {when:ago}';
    Given(phrase, function (this: unknown) {});
    compilation.track(new PhraseStep(parsePhrase(phrase), 'Given.Fact'), lastRegistered(supportCodeLibraryBuilder, phrase));
    defineParameterType({ name: 'ago', regexp: /\d+ days ago/, transformer: (value: string) => value });
    types.define('customer', Customer);

    const library = supportCodeLibraryBuilder.finalize(undefined);

    const [definition] = library.stepDefinitions;
    expect(definition?.pattern).toBeInstanceOf(RegExp);
    expect(phraseOf(definition?.pattern)).toBe(phrase);
    expect(definition?.matchesStepName('customer counts 3 days ago')).toBe(true);
  });

  it('raises a single error for all unknown placeholders, before any scenario', () => {
    supportCodeLibraryBuilder.reset(process.cwd(), () => 'id');
    const compilation = new PhraseCompilation();
    compilingBeforeFinalize(supportCodeLibraryBuilder, compilation, () => catalogWith(cucumberRegistry(supportCodeLibraryBuilder)));

    for (const phrase of ['opens {warehouseId}', 'closes {orderId}']) {
      Given(phrase, function (this: unknown) {});
      compilation.track(new PhraseStep(parsePhrase(phrase), 'When.ActorPerforms'), lastRegistered(supportCodeLibraryBuilder, phrase));
    }

    expect(() => supportCodeLibraryBuilder.finalize(undefined)).toThrow(/2 placeholders name a type that does not exist/);
  });

  it('wraps finalize once, and compiles each copy of the library once', () => {
    const builder = { finalize: () => 'built' };
    const compiled: string[] = [];
    const copy = (name: string) => ({ compileAll: () => compiled.push(name) }) as unknown as PhraseCompilation;
    const first = copy('first');

    compilingBeforeFinalize(builder, first, () => catalogWith(undefined));
    compilingBeforeFinalize(builder, first, () => catalogWith(undefined));
    compilingBeforeFinalize(builder, copy('second'), () => catalogWith(undefined));

    expect(builder.finalize()).toBe('built');
    expect(compiled).toEqual(['first', 'second']);
  });
});
