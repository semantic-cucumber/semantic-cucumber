import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { askConnection, connectionDefault } from '../../../../../src/entry-points/cli/generate/existing/connection-question';
import type { Choice, Prompter } from '../../../../../src/entry-points/cli/generate/questions';

const translate = createTranslator(CATALOGS.en, 'en');
const SUITE_VARIABLES = [
  { name: 'TEST_API_BASE_URL', fallback: 'http://localhost:8080' },
  { name: 'TEST_DB_HOST', fallback: 'localhost' },
  { name: 'TEST_DB_NAME', fallback: 'shop' },
  { name: 'TEST_DB_PASSWORD' },
];
const readBySuite = (name: string) => SUITE_VARIABLES.some((variable) => variable.name === name);

interface Question {
  readonly message: string;
  readonly choices?: readonly Choice<string>[];
  readonly defaultValue?: string;
}

function answering(answers: readonly string[]): Prompter & { readonly questions: Question[] } {
  const queue = [...answers];
  const questions: Question[] = [];
  const next = (question: Question): string => {
    questions.push(question);
    const answer = queue.shift();
    if (answer === undefined) throw new Error(`Unexpected question: ${question.message}`);
    return answer;
  };
  return {
    questions,
    select: async <T extends string>(message: string, choices: readonly Choice<T>[]) => next({ message, choices }) as T,
    choose: async () => [],
    route: async () => undefined,
    input: async (message: string, defaultValue?: string) => next({ message, ...(defaultValue === undefined ? {} : { defaultValue }) }),
    confirm: async () => true,
    browse: async () => undefined,
  };
}

describe('the default a proposed connection gives', () => {
  it('is the default of the variable it reads', () => {
    expect(connectionDefault('${TEST_API_BASE_URL}', SUITE_VARIABLES)).toBe('http://localhost:8080');
  });

  it('is the address its variables compose, each on its own default', () => {
    expect(connectionDefault('mysql://${TEST_DB_HOST}/${TEST_DB_NAME}', SUITE_VARIABLES)).toBe('mysql://localhost/shop');
  });

  it('is none when one of its variables has no default', () => {
    expect(connectionDefault('mysql://root:${TEST_DB_PASSWORD}@${TEST_DB_HOST}/shop', SUITE_VARIABLES)).toBeUndefined();
  });

  it('is the address itself when it reads no variable', () => {
    expect(connectionDefault('http://localhost:3000', SUITE_VARIABLES)).toBe('http://localhost:3000');
  });
});

describe('the question of a connection, in a terminal', () => {
  it('first offers to read the variable the suite reads, saying its default, and asks nothing more when kept', async () => {
    const prompter = answering(['keep']);

    const settled = await askConnection('baseUrl', '${TEST_API_BASE_URL}', SUITE_VARIABLES, readBySuite, prompter, translate);

    const [question] = prompter.questions;
    expect(question?.message).toBe('Address of the application under test');
    expect(question?.choices?.[0]?.value).toBe('keep');
    expect(question?.choices?.[0]?.name).toContain('TEST_API_BASE_URL');
    expect(question?.choices?.[0]?.name).toContain('as your suite does');
    expect(question?.choices?.[0]?.name).toContain('http://localhost:8080');
    expect(prompter.questions).toHaveLength(1);
    expect(settled).toEqual({ template: '${TEST_API_BASE_URL}' });
  });

  it('asks another address only once it is chosen, and makes it the default of the same variable', async () => {
    const prompter = answering(['other', 'http://localhost:9000']);

    const settled = await askConnection('baseUrl', '${TEST_API_BASE_URL}', SUITE_VARIABLES, readBySuite, prompter, translate);

    expect(prompter.questions[1]?.message).toBe('TEST_API_BASE_URL =');
    expect(settled).toEqual({ template: '${TEST_API_BASE_URL}', defaultOf: { name: 'TEST_API_BASE_URL', fallback: 'http://localhost:9000' } });
  });

  it('reads another address of a connection several variables compose from one variable of its own', async () => {
    const prompter = answering(['other', 'postgres://localhost:5432/shop']);

    const settled = await askConnection('database', 'mysql://${TEST_DB_HOST}/${TEST_DB_NAME}', SUITE_VARIABLES, readBySuite, prompter, translate);

    expect(prompter.questions[0]?.choices?.[0]?.name).toContain('TEST_DB_HOST, TEST_DB_NAME');
    expect(prompter.questions[1]?.message).toBe('DATABASE_URL =');
    expect(settled).toEqual({ template: '${DATABASE_URL}', defaultOf: { name: 'DATABASE_URL', fallback: 'postgres://localhost:5432/shop' } });
  });

  it('says when the variables it reads have no default', async () => {
    const prompter = answering(['keep']);

    await askConnection('database', 'mysql://root:${TEST_DB_PASSWORD}@${TEST_DB_HOST}/shop', SUITE_VARIABLES, readBySuite, prompter, translate);

    expect(prompter.questions[0]?.choices?.[0]?.name).toContain('no default');
  });

  it('says a variable the suite does not read yet is a new one', async () => {
    const prompter = answering(['keep']);

    await askConnection('cache', '${REDIS_URL}', [...SUITE_VARIABLES, { name: 'REDIS_URL', fallback: 'redis://localhost:6379' }], readBySuite, prompter, translate);

    expect(prompter.questions[0]?.choices?.[0]?.name).toContain('a new variable');
  });

  it('offers none for a connection the suite may go without, never for the application', async () => {
    const optional = answering(['none']);
    const required = answering(['keep']);

    const settled = await askConnection('broker', '${TEST_KAFKA_BROKER}', SUITE_VARIABLES, readBySuite, optional, translate);
    await askConnection('baseUrl', '${TEST_API_BASE_URL}', SUITE_VARIABLES, readBySuite, required, translate);

    expect(settled).toEqual({});
    expect(optional.questions[0]?.choices?.map((choice) => choice.value)).toEqual(['keep', 'other', 'none']);
    expect(required.questions[0]?.choices?.map((choice) => choice.value)).toEqual(['keep', 'other']);
  });

  it('offers none first when nothing is proposed for a connection the suite may go without', async () => {
    const prompter = answering(['none']);

    await askConnection('cache', undefined, SUITE_VARIABLES, readBySuite, prompter, translate);

    expect(prompter.questions[0]?.choices?.map((choice) => choice.value)).toEqual(['none', 'other']);
  });

  it('asks the address of the application straight away when nothing proposes one, as the default of its own variable', async () => {
    const prompter = answering(['http://localhost:3000']);

    const settled = await askConnection('baseUrl', undefined, [], () => false, prompter, translate);

    expect(prompter.questions[0]?.message).toBe('APP_BASE_URL =');
    expect(settled).toEqual({ template: '${APP_BASE_URL}', defaultOf: { name: 'APP_BASE_URL', fallback: 'http://localhost:3000' } });
  });

  it('comes back to the menu when another address is left empty, and says so where the choice is offered', async () => {
    const prompter = answering(['other', '', 'keep']);

    const settled = await askConnection('baseUrl', '${TEST_API_BASE_URL}', SUITE_VARIABLES, readBySuite, prompter, translate);

    const other = prompter.questions[0]?.choices?.find((choice) => choice.value === 'other');
    expect(other?.description).toContain('Enter alone comes back');
    expect(prompter.questions.map((question) => question.message)).toEqual(['Address of the application under test', 'TEST_API_BASE_URL =', 'Address of the application under test']);
    expect(settled).toEqual({ template: '${TEST_API_BASE_URL}' });
  });

  it('asks the address of the application again when it is left empty and nothing proposes one', async () => {
    const prompter = answering(['', 'http://localhost:3000']);

    const settled = await askConnection('baseUrl', undefined, [], () => false, prompter, translate);

    expect(prompter.questions).toHaveLength(2);
    expect(settled.template).toBe('${APP_BASE_URL}');
  });
});
