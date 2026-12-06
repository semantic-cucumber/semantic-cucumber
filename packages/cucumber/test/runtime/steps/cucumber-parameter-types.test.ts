import { defineParameterType, Given, supportCodeLibraryBuilder } from '@cucumber/cucumber';
import { describe, expect, it } from 'vitest';
import { StepMatcher } from '../../../src/analysis/phrases/matcher';
import { parameterTypeCoincidences, registryOwner } from '../../../src/analysis/checks/parameter-type-coincidences';
import { cucumberRegistry, registeredDefinitions, registeredParameterTypes, regexStepDefinitions, suiteParameterTypes } from '../../../src/runtime/steps/cucumber-parameter-types';

describe('registeredParameterTypes', () => {
  // Pins the private registry of the installed Cucumber: if a release moves it, this fails first.
  it('reads the types the suite defined in Cucumber, by name and regexp', () => {
    supportCodeLibraryBuilder.reset(process.cwd(), () => 'id');
    defineParameterType({ name: 'shop', regexp: /[A-Z]\w+ Store/, transformer: (value: string) => value });

    const shop = registeredParameterTypes(supportCodeLibraryBuilder).find((type) => type.name === 'shop');

    expect(shop).toEqual({ name: 'shop', regexp: '[A-Z]\\w+ Store' });
  });

  it('matches a sentence with a suite-defined type using that type’s own regexp', () => {
    supportCodeLibraryBuilder.reset(process.cwd(), () => 'id');
    defineParameterType({ name: 'shop', regexp: /[A-Z]\w+ Store/, transformer: (value: string) => value });
    const matcher = new StepMatcher(registeredParameterTypes(supportCodeLibraryBuilder), [], 'lenient');

    expect(matcher.matches('the order history of Acme Store is empty', 'the order history of {shop} is empty')).toBe(true);
    expect(matcher.matches('the order history of acme is empty', 'the order history of {shop} is empty')).toBe(false);
  });

  it('joins a type’s multiple regexps into one alternation', () => {
    const builder = {
      parameterTypeRegistry: { parameterTypes: [{ name: 'verb', regexpStrings: ['GET', 'POST'] }] },
    };

    expect(registeredParameterTypes(builder)).toEqual([{ name: 'verb', regexp: '(?:GET)|(?:POST)' }]);
  });

  it('returns nothing when the Cucumber registry cannot be found', () => {
    expect(registeredParameterTypes({})).toEqual([]);
    expect(registeredParameterTypes(undefined)).toEqual([]);
  });

  it('discards an anonymous type', () => {
    const builder = { parameterTypeRegistry: { parameterTypes: [{ name: '', regexpStrings: ['.*'] }] } };

    expect(registeredParameterTypes(builder)).toEqual([]);
  });
});

describe('suiteParameterTypes and regexStepDefinitions', () => {
  // Pins the private builder of the installed Cucumber, as the essai's case plays out at the first scenario.
  it('find in Cucumber the {account} of a suite and the regex step it hijacks', () => {
    supportCodeLibraryBuilder.reset(process.cwd(), () => 'id');
    defineParameterType({ name: 'account', regexp: /the customer's|another/, transformer: (value: string) => value });
    Given(/^the comment of (the customer's|another) account is set$/, () => {});
    Given('a plain {int} step', () => {});

    const suite = new Set(suiteParameterTypes(supportCodeLibraryBuilder, () => false).map(({ name }) => name));
    const coincidences = parameterTypeCoincidences(
      regexStepDefinitions(supportCodeLibraryBuilder),
      registryOwner(cucumberRegistry(supportCodeLibraryBuilder), (name) => suite.has(name)),
    );

    expect(coincidences).toHaveLength(1);
    expect(coincidences[0]).toMatchObject({ type: 'account', group: "the customer's|another" });
    expect(coincidences[0]?.file).toContain('cucumber-parameter-types.test.ts');
    expect(coincidences[0]?.line).toBeGreaterThan(0);
  });

  it('discard the types Cucumber provides and those the lib declares', () => {
    const builder = {
      parameterTypeRegistry: {
        parameterTypes: [
          { name: 'int', regexpStrings: ['-?\\d+'], builtin: true },
          { name: 'actor', regexpStrings: ['customer'] },
          { name: 'account', regexpStrings: ['another'] },
        ],
      },
    };

    expect(suiteParameterTypes(builder, (name) => name === 'actor')).toEqual([{ name: 'account', regexps: ['another'] }]);
  });

  it('return nothing when the Cucumber builder cannot be found', () => {

    expect(suiteParameterTypes(undefined, () => false)).toEqual([]);
    expect(regexStepDefinitions({})).toEqual([]);
  });
});

describe('registeredDefinitions', () => {
  const compiled = Object.defineProperty(/^the customer email is unconfirmed$/, Symbol.for('semantic-cucumber.phrase'), {
    value: 'the {customer} email is unconfirmed',
  });
  const builder = {
    stepDefinitionConfigs: [
      { pattern: compiled, uri: 'steps/user.steps.ts', line: 135 },
      { pattern: /^the customer email is unconfirmed$/, uri: 'steps/old.steps.ts', line: 3 },
      { pattern: 'the customer is not enabled', uri: 'steps/old.steps.ts', line: 7 },
    ],
  };

  it('tells a compiled phrase, written as its author wrote it, from an old definition', () => {
    const definitions = registeredDefinitions(builder, () => false);

    expect(definitions.map(({ site, semantic }) => ({ site, semantic }))).toEqual([
      { site: { source: 'the {customer} email is unconfirmed', file: 'steps/user.steps.ts', line: 135 }, semantic: true },
      { site: { source: '/^the customer email is unconfirmed$/', file: 'steps/old.steps.ts', line: 3 }, semantic: false },
      { site: { source: 'the customer is not enabled', file: 'steps/old.steps.ts', line: 7 }, semantic: false },
    ]);
  });

  it('matches a regex itself, and an old Cucumber expression through the run’s matcher', () => {
    const [phrase, regex, expression] = registeredDefinitions(builder, (text, pattern) => text === pattern);

    expect(phrase?.matches('the customer email is unconfirmed')).toBe(true);
    expect(regex?.matches('the customer email is unconfirmed')).toBe(true);
    expect(expression?.matches('the customer is not enabled')).toBe(true);
  });
});
