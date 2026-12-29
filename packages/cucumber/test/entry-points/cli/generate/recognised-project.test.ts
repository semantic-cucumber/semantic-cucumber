import { describe, expect, it } from 'vitest';
import type { Candidate } from '../../../../src/entry-points/cli/generate/known-project';
import type { Prompter } from '../../../../src/entry-points/cli/generate/questions';
import { recognisedAmong } from '../../../../src/entry-points/cli/generate/recognised-project';
import { CATALOGS, createTranslator } from '../../../../src/i18n';

const orders: Candidate = { id: 'orders', name: 'Commandes', proven: true, folder: '/work/orders' };
const namesake: Candidate = { id: 'api', name: 'api', proven: false };
const YES = /^Yes/;
const NO = /^No/;

/** Someone who answers by the words shown, and presses Enter where no answer is given. */
async function answered(candidates: readonly Candidate[], answers: readonly (RegExp | boolean | 'Enter')[]) {
  const queue = [...answers];
  const questions: string[] = [];
  const shown: { readonly name: string; readonly description?: string }[][] = [];
  const prompter = {
    select: async (message: string, choices: readonly { readonly value: string; readonly name: string }[], proposed?: string) => {
      questions.push(message);
      shown.push([...choices]);
      const answer = queue.shift();
      return answer instanceof RegExp ? choices.find(({ name }) => answer.test(name))!.value : proposed;
    },
    confirm: async (message: string, proposed: boolean) => {
      questions.push(message);
      const answer = queue.shift();
      return answer === 'Enter' ? proposed : answer;
    },
  } as unknown as Prompter;
  const recognised = await recognisedAmong(candidates, prompter, createTranslator(CATALOGS.en, 'en'));
  expect(queue).toEqual([]);
  return { recognised: recognised?.id, questions, shown };
}

describe('a project whose code proves it is a clone', () => {
  it('is the same when Enter is pressed, with nothing to confirm', async () => {
    expect((await answered([orders], ['Enter'])).recognised).toBe('orders');
  });

  it('is a new one only once confirmed, its history starting again', async () => {
    const { recognised, questions } = await answered([orders], [NO, true]);

    expect(recognised).toBeUndefined();
    expect(questions[1]).toMatch(/start from nothing.*"Commandes"/);
  });

  it('is asked about again when Enter is pressed at the confirmation', async () => {
    expect((await answered([orders], [NO, 'Enter', 'Enter'])).recognised).toBe('orders');
  });
});

describe('a project that only bears the name of another', () => {
  it('is a new one when Enter is pressed, the question saying the doubt', async () => {
    const { recognised, questions } = await answered([namesake], ['Enter']);

    expect(recognised).toBeUndefined();
    expect(questions).toEqual([expect.stringContaining('may be a clone')]);
  });

  it('is the same only once confirmed, their results joined for good', async () => {
    const { recognised, questions } = await answered([namesake], [YES, true]);

    expect(recognised).toBe('api');
    expect(questions[1]).toMatch(/"api".*cannot be taken apart/);
    expect((await answered([namesake], [YES, 'Enter', 'Enter'])).recognised).toBeUndefined();
  });
});

describe('a project like several others', () => {
  it('is told which one it is by name, the proven clone proposed, a namesake confirmed', async () => {
    const { recognised, shown } = await answered([orders, namesake], ['Enter']);

    expect(recognised).toBe('orders');
    expect(shown[0]!.map(({ name, description }) => [name, description])).toEqual([['Yes, it is "Commandes"', '/work/orders'], ['Yes, it is "api"', undefined], ['No, this is a new project', undefined]]);
    expect((await answered([orders, namesake], [/api/, true])).recognised).toBe('api');
  });

  it('asks nothing when none is like it', async () => {
    expect((await answered([], [])).questions).toEqual([]);
  });
});
