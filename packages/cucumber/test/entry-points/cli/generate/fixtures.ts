import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS } from '../../../../src/i18n';
import type { Choice, Prompter } from '../../../../src/entry-points/cli/generate/questions';
import type { Exploration } from '../../../../src/entry-points/cli/generate/explorers/terminal-explorer';

/** A project on disk, files given relative to its root. */
export function projectWith(files: Readonly<Record<string, string>>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'generate-'));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  return root;
}

export const INIT_SOURCE = [
  "import { initSemantics } from '@semantic-cucumber/cucumber';",
  "import { back } from '@semantic-cucumber/system';",
  '',
  'initSemantics({',
  '  actors: {},',
  "  infra: back({ baseUrl: 'http://localhost:3000' }),",
  '});',
  '',
].join('\n');

export const FRONT_INIT_SOURCE = INIT_SOURCE.replace(/\bback\b/g, 'front');

/** Answers given in advance, and the questions that were asked. */
export function scriptedPrompter(
  answers: readonly (string | boolean | readonly string[])[],
  { projectName }: { readonly projectName?: string } = {},
): Prompter & { readonly asked: string[]; readonly proposed: (string | undefined)[]; readonly browsed: Exploration[] } {
  const queue = [...answers];
  const browsed: Exploration[] = [];
  const asked: string[] = [];
  const proposed: (string | undefined)[] = [];
  const next = <T>(message: string): T => {
    asked.push(message);
    if (queue.length === 0) throw new Error(`Unexpected question: ${message}`);
    return queue.shift() as T;
  };
  return {
    asked,
    proposed,
    browsed,
    select: async <T extends string>(message: string, _choices: readonly Choice<T>[]) => next<T>(message),
    choose: async <T extends string>(message: string, _choices: readonly Choice<T>[]) => next<T[]>(message),
    route: async (message: string) => next<string | undefined>(message),
    input: async (message: string, defaultValue?: string) => {
      proposed.push(defaultValue);
      // Asked of every suite, and beside the point of most tests: the name proposed is taken.
      if (message === CATALOGS.en['init.ask.name']) return projectName ?? defaultValue ?? '';
      return next<string>(message);
    },
    confirm: async (message: string) => next<boolean>(message),
    browse: async (exploration) => {
      browsed.push(exploration);
    },
  };
}

/** A back service: two actors, MySQL + Kafka + partners, two domains, two views in one cell. */
export const BACK_ANSWERS = [
  'test/integration', 'back', 'http://localhost:8081',
  'customer', 'Human', 'merchandiser', 'Human', '',
  ['mysql', 'kafka', 'http'],
  'shipping, order',
  'shipments, audit', 'customers',
  '', 'carrier',
  '', '',
  true,
];

/** A front: one actor, the browser answering the API, a page and a partner without domain or path of its own, no page of refusal. */
export const FRONT_ANSWERS = [
  'test/integration', 'front', '',
  'member', 'Human', '',
  'interception',
  '',
  'tasks, task detail', 'element', 'main', 'authenticated', 'public', 'task-api', '',
  '', '', '',
  true,
];

/** The same front, the application leading a refused user to a page of its own for each code. */
export const FRONT_ANSWERS_WITH_REFUSALS = [...FRONT_ANSWERS.slice(0, -4), '/unauthorized', '/forbidden', '/not-found', true];
