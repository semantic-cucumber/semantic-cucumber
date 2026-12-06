import type { MessageKey, Translate } from '../../../i18n';
import type { ActorKind } from '../../../analysis/declarations/actor-kinds';
import { locationAt } from '../workspace/locations';
import type { EditorProject } from '../workspace/editor-project';
import type { Command, Intention, WizardOption } from '../protocol';

const ACTOR_INTENTIONS: Readonly<Record<ActorKind, Intention>> = {
  human: 'actorHuman',
  anonymous: 'actorAnonymous',
  system: 'actorSystem',
  service: 'actorService',
  cron: 'actorCron',
  consumer: 'actorConsumer',
  webhook: 'actorWebhook',
};

/** A link of a view to a line of a file: the text it is drawn on says what it is. */
export function revealLink(file: string, line: number, lines?: { readonly highlighted: readonly number[]; readonly dimmed: readonly number[] }): Command<'semanticCucumber.reveal'> {
  return {
    title: '',
    command: 'semanticCucumber.reveal',
    arguments: [{ location: locationAt(file, line), ...(lines === undefined ? {} : { highlightedLines: lines.highlighted, dimmedLines: lines.dimmed }) }],
  };
}

export function actorViewLink(target: string): Command<'semanticCucumber.openView'> {
  return { title: '', command: 'semanticCucumber.openView', arguments: [{ kind: 'actors', target }] };
}

export function actorIntention(kind: ActorKind | undefined): Intention {
  return ACTOR_INTENTIONS[kind ?? 'human'];
}

/** A key built from a value the catalog may not know — an operation, a status — falls back to the value. */
export function translateOr(translate: Translate<MessageKey>, key: string, fallback: string): string {
  try {
    return translate(key as MessageKey);
  } catch {
    return fallback;
  }
}

export function durationOf(milliseconds: number): string {
  return milliseconds < 1000 ? `${Math.round(milliseconds)} ms` : `${(milliseconds / 1000).toFixed(1)} s`;
}

/** `features/a.feature:12` → the file and its 1-based line. */
export function splitTarget(target: string): [string | undefined, number] {
  const match = /^(.*):(\d+)$/.exec(target);
  return match === null ? [undefined, 0] : [match[1], Number(match[2])];
}

/** An actor type to choose, with its kind. */
export function actorTypeOption(project: EditorProject, type: string, translate: Translate<MessageKey>): WizardOption {
  const kind = project.kindOf(type);
  return { id: type, label: type, ...(kind === undefined ? {} : { description: translateOr(translate, `editor.actorKind.${kind}`, kind) }), intention: actorIntention(kind), tags: [] };
}
