import { isActorsAct } from '../../../vocabulary/steps/convention';
import path from 'node:path';
import type { MessageKey, Translator } from '../../../i18n';
import type { StepDeclaration } from '../../../analysis/declarations/step-declarations';
import { capitalizeFirst } from '../../../support/text/capitalize-first';
import type { EditorProject, ResolvedStep, StepMatchFound } from '../workspace/editor-project';
import type { Shows } from '../workspace/display-settings';
import { fileLink, lineRange, uriOf } from '../workspace/locations';
import { markdownCode, markdownText } from '../workspace/markdown-text';
import type { WizardStart } from '../protocol';
import { grantHover, scopesHover } from './scope-hover';
import { translateOr } from '../views/view-texts';
import { siblingSteps, type Sibling, type SiblingGroup } from './sibling-steps';
import { purposeOf } from '../workspace/step-purpose';
import { actorWhoPlays } from '../workspace/step-actors';
import { facetOf, referencesOf, type TouchedReference } from '../workspace/touched-systems';
import { durationWritten } from '../../../vocabulary/time/instant-text';

/** The Markdown an editor shows over a step or an actor, or nothing. */
export function hoverAt(project: EditorProject, file: string, text: string, steps: readonly ResolvedStep[], line: number, character: number, translate: Translator, shows: Shows): string | undefined {
  const step = steps.find((candidate) => candidate.line === line && character >= candidate.textStart && character <= candidate.textEnd);
  if (step === undefined) return undefined;
  const mention = project.mentionAt(steps, line, character);
  if (mention !== undefined) return actorHover(project, mention.type, translate);
  const scopes = shows('featureFiles.scopeHovers') ? [scopesHover(project, file, steps, line, translate), grantHover(project, file, steps, line, translate)].filter((part) => part !== undefined) : [];
  const instant = project.instantAt(step, character - step.textStart);
  const instantPart = instant === undefined ? [] : [instantHover(instant.written, translate)];
  return [...instantPart, stepHover(project, { file, text, steps }, step, translate, shows), ...scopes].join('\n\n---\n\n');
}

/** What an instant of a step names, read as the run reads it. */
function instantHover(written: string, translate: Translator): string {
  const duration = durationWritten(written);
  if (duration === undefined) return translate('editor.hover.instant.now', { written: markdownText(written) });
  return translate(duration.side === 'ago' ? 'editor.hover.instant.ago' : 'editor.hover.instant.ahead', { written: markdownText(written), duration: markdownCode(duration.duration) });
}

interface HoveredFeature {
  readonly file: string;
  /** As the editor holds it, typed since the analysis or not: the steps were read from it. */
  readonly text: string;
  readonly steps: readonly ResolvedStep[];
}

function actorHover(project: EditorProject, type: string, translate: Translator): string | undefined {
  const className = project.classOfType(type);
  const site = className === undefined ? undefined : project.classSite(className);
  const kind = project.kindOf(type) ?? 'human';
  if (className === undefined || site === undefined) return undefined;
  return translate('editor.hover.actor', {
    type: markdownText(capitalizeFirst(type)),
    kind: translate(`editor.actorKind.${kind}` as MessageKey),
    className: markdownCode(className),
    link: fileLink(project.displayRoot, site.file, site.line),
  });
}

function stepHover(project: EditorProject, feature: HoveredFeature, step: ResolvedStep, translate: Translator, shows: Shows): string {
  const matches = step.played[0]?.matches ?? [];
  // The undefined step's warning is the diagnostic's, which VS Code already shows in this hover.
  if (matches.length === 0) return createDefinitionLink(feature.file, step, translate);
  const receives = matches.some(({ declaration }) => declaration.operation === 'MessageReceived');
  const triggered = receives ? triggeredBy(project, feature, step) : [];
  const blocks = matches.map((match) => declarationHover(project, match, match.declaration.operation === 'MessageReceived' ? triggered : [], translate, shows));
  const heading = matches.length > 1 ? [translate('editor.hover.ambiguous', { count: matches.length })] : [];
  return [...heading, ...blocks].join('\n\n---\n\n');
}

/** The use cases the scenario of the step triggers by its tags; a Background's step opens every scenario of its feature. */
function triggeredBy(project: EditorProject, { file, text, steps }: HoveredFeature, step: ResolvedStep): string[] {
  const byScenario = project.playedByScenario(file, text, steps);
  const scenarios = step.inBackground ? [...byScenario.values()] : [byScenario.get(step.blockLine)].filter((played) => played !== undefined);
  return [...new Set(scenarios.flatMap((played) => played.triggered))];
}

/** The quick fix's assistant, one click away instead of two. */
function createDefinitionLink(file: string, step: ResolvedStep, translate: Translator): string {
  const start: WizardStart = { kind: 'definition', at: { uri: uriOf(file), range: lineRange(step.line, step.textStart, step.textEnd) } };
  return `[${translate('editor.action.createDefinition')}](command:semanticCucumber.startWizard?${encodeURIComponent(JSON.stringify([start]))})`;
}

function declarationHover(project: EditorProject, match: StepMatchFound, triggered: readonly string[], translate: Translator, shows: Shows): string {
  const { declaration } = match;
  const references = referencesOf(declaration, project.systems);
  const lines: string[] = [...headingsOf(project, match, references, triggered, translate)];
  lines.push(...references.map((reference) => systemLine(project, reference, translate)));
  lines.push(...eventLine(project, declaration.receives));
  const file = path.join(project.root, declaration.file);
  lines.push(translate('editor.hover.definedIn', { link: fileLink(project.displayRoot, file, declaration.line - 1, `${path.relative(project.displayRoot, file)}:${declaration.line}`) }));
  const groups = shows('featureFiles.siblingHovers') ? siblingSteps(declaration, project.declarations, project.systems, (other) => project.usesOf(other)) : [];
  lines.push(...groups.flatMap((group) => siblingSection(project, declaration, group, translate)));
  return lines.join('\n\n');
}

/** What a When plays, by whom or upon which event, each use case with its routes below; else what the step is for. */
function headingsOf(project: EditorProject, match: StepMatchFound, references: readonly TouchedReference[], triggered: readonly string[], translate: Translator): string[] {
  const { declaration } = match;
  if (declaration.operation === undefined) return [translate('editor.hover.plain')];
  if (isActorsAct(declaration.operation)) return playedHeadings(project, match, translate);
  if (declaration.operation === 'MessageReceived' && triggered.length > 0) {
    const event = markdownText(eventIdOf(project, declaration.receives));
    return triggered.flatMap((name) => [bold(translate('editor.hover.triggeredUseCase', { useCase: useCaseLink(project, name), event })), ...routesLine(project, name)]);
  }
  return [bold(purposeOf(declaration.role, declaration.operation, references, translate))];
}

function playedHeadings(project: EditorProject, match: StepMatchFound, translate: Translator): string[] {
  const player = actorWhoPlays(match, (typeName) => project.isActorType(typeName));
  // A slot holds a type, `a customer`, or someone: only someone is named in the title.
  const actor = player === undefined || project.actorTypes.includes(player) ? undefined : markdownText(player);
  const { performs } = match.declaration;
  if (performs === undefined) return [bold(actor === undefined ? translate('editor.hover.withoutUseCase') : translate('editor.hover.playedWithoutUseCase', { actor }))];
  const useCase = useCaseLink(project, performs);
  return [bold(actor === undefined ? translate('editor.hover.useCase', { useCase }) : translate('editor.hover.playedUseCase', { useCase, actor })), ...routesLine(project, performs)];
}

function useCaseLink(project: EditorProject, name: string): string {
  const action = project.action(name);
  const site = project.useCaseSite(name);
  const description = action?.description ?? name;
  return site === undefined ? markdownText(description) : fileLink(project.displayRoot, site.file, site.line, description);
}

function routesLine(project: EditorProject, name: string): string[] {
  const routes = project.action(name)?.routes ?? [];
  return routes.length === 0 ? [] : [routes.map((route) => markdownCode(`${route.method} ${route.path}`)).join(' · ')];
}

function eventIdOf(project: EditorProject, name: string | undefined): string {
  return project.analysis.events.find((declared) => declared.name === name)?.id ?? name ?? '';
}

const bold = (text: string) => `**${text}**`;

function eventLine(project: EditorProject, name: string | undefined): string[] {
  const event = name === undefined ? undefined : project.analysis.events.find((declared) => declared.name === name);
  if (event === undefined) return [];
  const site = project.eventSite(event.name);
  const shownName = site === undefined ? markdownText(event.name) : fileLink(project.displayRoot, site.file, site.line, event.name);
  return [`📨 ${markdownCode(event.id)} · ${shownName} · ${markdownCode(event.topic)}`];
}

const KIND_ICONS: Readonly<Record<string, string>> = {
  SqlDatabase: '🗄️',
  DocumentDatabase: '🗄️',
  Cache: '🔑',
  MessageBus: '📨',
  Mailbox: '✉️',
  PushChannel: '📡',
  ExternalApi: '🌐',
  Browser: '🖥️',
};

function systemLine(project: EditorProject, { root, path: reference, system }: TouchedReference, translate: Translator): string {
  const facet = facetOf(reference);
  const target = facet === undefined ? '' : ` — ${markdownText(facet)}`;
  if (system === undefined) return translate('editor.hover.notASystem', { reference: markdownCode([root, ...reference].join('.')) }) + target;
  const kind = translateOr(translate, `editor.systemKind.${system.kind}`, system.kind);
  const canonical = system.canonicalName === undefined ? '' : ` · ${markdownCode(system.canonicalName)}`;
  return `${KIND_ICONS[system.kind] ?? '◇'} ${kind} · ${fileLink(project.displayRoot, system.file, system.line, system.variable)}${canonical}${target}`;
}

const LISTED = 6;

function siblingSection(project: EditorProject, declaration: StepDeclaration, group: SiblingGroup, translate: Translator): string[] {
  if (group.variants.length + group.counterparts.length + group.cousins.length === 0) return [];
  const sibling = (each: Sibling) => siblingLink(project, each.declaration);
  const lines = [translate('editor.hover.siblings', { target: markdownCode([group.system.variable, group.part].filter(Boolean).join('.')) })];
  lines.push(
    ...group.variants.slice(0, LISTED).map((each) =>
      each.declaration.operation === undefined
        ? `⊘ ${sibling(each)} · ${translate('editor.hover.uses', { count: each.uses })} · ${translate('editor.hover.toMigrate')}`
        : `◆ ${sibling(each)} · ${translate('editor.hover.uses', { count: each.uses })}`,
    ),
  );
  if (group.variants.length > LISTED) lines.push(translate('editor.hover.moreListed', { count: group.variants.length - LISTED }));
  if (group.counterparts.length > 0) {
    const key = declaration.role === 'context' ? 'editor.hover.checkedBy' : 'editor.hover.setUpBy';
    lines.push(translate(key, { steps: group.counterparts.slice(0, LISTED).map(sibling).join(' · ') }));
  }
  if (group.cousins.length > 0) lines.push(translate('editor.hover.otherParts', { count: group.cousins.length, system: markdownCode(group.system.variable) }));
  return [lines.join('  \n')];
}

function siblingLink(project: EditorProject, declaration: StepDeclaration): string {
  const phrase = typeof declaration.pattern === 'string' ? declaration.pattern : `/${declaration.pattern.source}/`;
  return fileLink(project.displayRoot, path.join(project.root, declaration.file), declaration.line - 1, phrase);
}
