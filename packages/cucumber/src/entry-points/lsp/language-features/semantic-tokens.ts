import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { SEMANTIC_TOKEN_TYPES } from '../protocol';

/** The actors of a feature as LSP tokens: what each is, its colour left to the IDE. */
export function actorTokens(project: EditorProject, steps: readonly ResolvedStep[]): number[] {
  const mentions = steps.flatMap((step) => project.mentionsIn(step, steps));
  const data: number[] = [];
  let line = 0;
  let start = 0;
  for (const mention of mentions) {
    const deltaLine = mention.line - line;
    data.push(deltaLine, deltaLine === 0 ? mention.start - start : mention.start, mention.end - mention.start, SEMANTIC_TOKEN_TYPES.indexOf(mention.named ? 'namedActor' : 'actorType'), 0);
    line = mention.line;
    start = mention.start;
  }
  return data;
}
