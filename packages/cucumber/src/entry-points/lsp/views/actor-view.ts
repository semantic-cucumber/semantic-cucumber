import path from 'node:path';
import type { MessageKey, Translator } from '../../../i18n';
import type { ActionDeclaration } from '../../../analysis/declarations/actions';
import { capitalizeFirst } from '../../../support/text/capitalize-first';
import type { EditorProject } from '../workspace/editor-project';
import type { ActorSection, ActorUseCase, ActorView, Intention, ViewText } from '../protocol';
import { playedUseCases, repertoireOf, type Played } from './use-case-repertoire';
import { actorIntention, actorViewLink, revealLink } from './view-texts';
import { scenariosNaming } from '../language-features/usage-lenses';

/** One actor type, or `all`: what each does, the use cases it plays and the scenarios where it does. */
export function actorView(project: EditorProject, target: string, translate: Translator): ActorView {
  const types = [...project.actorTypes].sort((left, right) => left.localeCompare(right));
  if (types.length === 0) return { unavailable: translate('editor.actors.none') };
  if (target !== 'all' && !types.includes(target)) return { unavailable: translate('editor.actors.unknown', { type: target }) };
  const played = playedUseCases(project);
  const shown = target === 'all' ? types : [target];
  const actors = shown.map((type) => actorSection(project, type, played, translate));
  if (target === 'all') return { title: translate('editor.actors.titleAll'), actors };
  const others = types
    .filter((type) => type !== target)
    .map((type) => ({ name: { text: capitalizeFirst(type), link: actorViewLink(type) }, kind: kindLabel(project, type, translate), intention: intentionOf(project, type) }));
  return {
    title: translate('editor.actors.title', { actor: capitalizeFirst(target) }),
    actors,
    ...(others.length === 0 ? {} : { others: { heading: translate('editor.actors.others'), actors: others } }),
  };
}

function actorSection(project: EditorProject, type: string, played: readonly Played[], translate: Translator): ActorSection {
  const className = project.classOfType(type);
  const useCases = repertoireOf(project, type, played).sort((left, right) => left.action.description.localeCompare(right.action.description));
  const evidence = useCases.flatMap((entry) => entry.played);
  const domains = new Map<string | undefined, typeof useCases>();
  for (const entry of useCases) domains.set(entry.action.domain, [...(domains.get(entry.action.domain) ?? []), entry]);
  const groups =
    domains.size <= 1
      ? [{ useCases: useCases.map((entry) => useCaseEntry(project, entry, translate)) }]
      : [...domains]
          .sort(([left], [right]) => (left === undefined ? 1 : right === undefined ? -1 : left.localeCompare(right)))
          .map(([domain, entries]) => ({ heading: domain ?? translate('editor.actors.noDomain'), useCases: entries.map((entry) => useCaseEntry(project, entry, translate)) }));
  return {
    name: capitalizeFirst(type),
    kind: kindLabel(project, type, translate),
    intention: intentionOf(project, type),
    declaration: declarationOf(project, className, translate),
    summary: [
      translate('editor.count.useCases', { count: useCases.length }),
      translate('editor.actors.playsUseCaseIn', { count: new Set(evidence.map(scenarioKey)).size }),
      translate('editor.actors.namedIn', { count: scenariosNaming(project, type) }),
    ].join(' · '),
    groups,
  };
}

function useCaseEntry(project: EditorProject, { action, played }: { action: ActionDeclaration; played: readonly Played[] }, translate: Translator): ActorUseCase {
  const scenarios = new Set(played.map(scenarioKey)).size;
  const site = project.useCaseSite(action.name);
  const byFeature = new Map<string, Played[]>();
  for (const entry of played) byFeature.set(entry.file, [...(byFeature.get(entry.file) ?? []), entry]);
  const features = [...byFeature]
    .map(([file, entries]) => ({ display: path.relative(project.displayRoot, file), file, entries }))
    .sort((left, right) => left.display.localeCompare(right.display))
    .map(({ display, file, entries }) => ({
      feature: { text: display, link: revealLink(file, 0) },
      scenarios: [...new Map(entries.map((entry) => [entry.scenarioLine, entry])).values()]
        .sort((left, right) => left.scenarioLine - right.scenarioLine)
        .map((entry) => ({ text: entry.scenarioName, link: revealLink(file, entry.scenarioLine) })),
    }));
  return {
    title: action.description,
    badge: scenarios === 0 ? { text: translate('editor.actors.noScenarioBadge'), intention: 'warning' } : { text: translate('editor.count.scenarios', { count: scenarios }) },
    implementedBy: { text: translate('editor.actors.implementedBy'), name: site === undefined ? { text: action.name } : { text: action.name, link: revealLink(site.file, site.line) } },
    routes: action.routes.map((route) => `${route.method} ${route.path}`),
    features,
    ...(features.length === 0 ? { noScenario: translate('editor.actors.noScenario') } : {}),
  };
}

function declarationOf(project: EditorProject, className: string | undefined, translate: Translator): ViewText | { readonly warning: string } {
  const site = className === undefined ? undefined : project.classSite(className);
  if (className !== undefined && site !== undefined) return { text: className, link: revealLink(site.file, site.line) };
  if (className?.startsWith('Actors.') === true) return { text: className };
  return { warning: translate('editor.actors.classNotFound', { className: className ?? '?' }) };
}

function kindLabel(project: EditorProject, type: string, translate: Translator): string {
  return translate(`editor.actorKind.${project.kindOf(type) ?? 'human'}` as MessageKey);
}

function intentionOf(project: EditorProject, type: string): Intention {
  return actorIntention(project.kindOf(type));
}

const scenarioKey = (entry: Played) => `${entry.file}:${entry.scenarioLine}`;
