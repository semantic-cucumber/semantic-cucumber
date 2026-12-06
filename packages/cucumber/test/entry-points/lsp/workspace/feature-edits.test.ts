import { describe, expect, it } from 'vitest';
import type { EditorProject } from '../../../../src/entry-points/lsp/workspace/editor-project';
import { appliedEdits, presentationEdits, presentationOf } from '../../../../src/entry-points/lsp/workspace/feature-edits';
import { readFeatureSteps } from '../../../../src/entry-points/lsp/workspace/feature-steps';

const project = { declarations: [{ operation: 'ActorIs', pattern: '{actorName} is a {actorType}' }] } as unknown as EditorProject;

const presented = (text: string, line: number) => {
  const steps = readFeatureSteps(text);
  const step = steps.find((candidate) => candidate.line === line)!;
  return appliedEdits(text, presentationEdits(text, steps, step, presentationOf(project, text, 'Ada', 'client')).edits);
};

describe('the presentation the editor adds at the top of a scenario', () => {
  it('is written in the language of the feature, the Given it now precedes reading on as an And', () => {
    const french = ['# language: fr', 'Fonctionnalité: F', '', '  Scénario: S', '    Soit the echo answers', '    Quand Ada reads the echo', ''].join('\n');

    expect(presented(french, 5)).toBe(
      ['# language: fr', 'Fonctionnalité: F', '', '  Scénario: S', '    Soit Ada is a client', '    Et the echo answers', '    Quand Ada reads the echo', ''].join('\n'),
    );
  });

  it('is written in English in a feature that declares no language', () => {
    const english = ['Feature: F', '', '  Scenario: S', '    Given the echo answers', '    When Ada reads the echo', ''].join('\n');

    expect(presented(english, 4)).toBe(['Feature: F', '', '  Scenario: S', '    Given Ada is a client', '    And the echo answers', '    When Ada reads the echo', ''].join('\n'));
  });
});
