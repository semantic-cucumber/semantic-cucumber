import { describe, expect, it } from 'vitest';
import { procedureOf, type Step } from './procedure';
import { procedureMarkdown, stepLines } from './step-text';

describe('a step as the console shows it', () => {
  it('says its rank, how it is played, where, whether it can be undone, why, and its commands filled in', () => {
    const step: Step = { id: 'x', title: 'Publier {version}', why: 'Parce que.', kind: 'confirm', where: 'public', irreversible: true, pace: 'hour', paceWhy: 'Le dépôt est vide.', commands: ['git push origin v{version}'] };

    expect(stepLines(step, { index: 3, total: 9 }, { version: '0.1.0' })).toEqual([
      '── 3/9 · Publier 0.1.0',
      '   vous confirmez, puis l’assistant exécute · dépôt public de la lib · irréversible',
      '   Ensuite, enchaîner dans l’heure. Le dépôt est vide.',
      '',
      '   Parce que.',
      '',
      '   $ git push origin v0.1.0',
    ]);
  });
});

describe('the pace of a step', () => {
  it('says when the author may stop after it', () => {
    const step: Step = { id: 'x', title: 'Vérifier', why: 'Parce que.', kind: 'auto', where: 'lib', pace: 'free', commands: [] };

    expect(stepLines(step, { index: 1, total: 2 }, {})[2]).toBe('   Ensuite, pause possible.');
  });

  it('says the rest is done the same day', () => {
    const step: Step = { id: 'x', title: 'Publier', why: 'Parce que.', kind: 'manual', where: 'web', pace: 'day', paceWhy: 'Le site annonce la version.', commands: [] };

    expect(stepLines(step, { index: 1, total: 2 }, {})[2]).toBe('   Ensuite, finir le jour même. Le site annonce la version.');
  });
});

describe('the procedure in Markdown', () => {
  it('lists every step of every phase, in order, with the version filled in', () => {
    const procedure = procedureOf();
    const markdown = procedureMarkdown(procedure, { version: '0.1.0' });
    const titles = [...markdown.matchAll(/^### \d+\/\d+ · (.+)$/gm)].map((match) => match[1]);

    expect(titles).toHaveLength(procedure.phases.reduce((count, phase) => count + phase.steps.length, 0));
    expect(markdown.startsWith('# Publier semantic-cucumber 0.1.0')).toBe(true);
  });
});
