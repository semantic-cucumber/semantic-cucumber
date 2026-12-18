import type { Translator } from '../../../i18n';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { fileLink } from '../workspace/locations';
import { markdownText } from '../workspace/markdown-text';
import { exampleRowsOf, readActorScope, scenarioHolding, scopeTree, type ActorScopeReading, type ScopeFolder, type TargetReach } from '../workspace/scopes';

/** The scopes of the scenario holding a `ResourceInScope` step, its own resources standing out; nothing when it places none. */
export function scopesHover(project: EditorProject, file: string, steps: readonly ResolvedStep[], line: number, translate: Translator): string | undefined {
  const scenario = scenarioHolding(steps, line);
  const folders = scopeTree(project, scenario, line);
  if (folders.length === 0) return undefined;
  const rows = exampleRowsOf(scenario);
  const heading = rows > 1 ? translate('editor.scopes.firstRow', { count: rows }) : translate('editor.scopes.heading');
  return [heading, '', ...folders.flatMap((folder) => folderLines(project, file, folder, translate))].join('\n');
}

/** What an `ActorHasAccessToScope` step does to the acts of its scenario; nothing when the line grants nothing. */
export function grantHover(project: EditorProject, file: string, steps: readonly ResolvedStep[], line: number, translate: Translator): string | undefined {
  const reading = readActorScope(project, scenarioHolding(steps, line), line);
  return reading === undefined ? undefined : [verdictOf(reading, translate), ...reading.targets.map((target) => targetLine(project, file, target, translate))].join('\n');
}

function folderLines(project: EditorProject, file: string, folder: ScopeFolder, translate: Translator): string[] {
  const scope = markdownText(folder.scope ?? translate('editor.scopes.unnamed'));
  const title = folder.placedByHoveredStep ? `- 📂 **${scope}**` : `- 📁 ${scope}`;
  const resources = folder.resources.map((resource) => {
    const link = fileLink(project.displayRoot, file, resource.line, resource.value);
    return resource.placedByHoveredStep ? `  - ✚ **${link}** — ${translate('editor.scopes.thisStep')}` : `  - ${link}`;
  });
  return [title, ...resources];
}

function verdictOf(reading: ActorScopeReading, translate: Translator): string {
  const values = { actor: markdownText(reading.actor ?? translate('editor.grant.theActor')), scope: markdownText(reading.scope) };
  const reaches = new Set(reading.targets.map((target) => target.reach));
  if (reaches.has('outOfReach')) return translate('editor.grant.leaves', values);
  if (reaches.has('granted')) return translate('editor.grant.puts', values);
  if (reaches.has('grantedElsewhere')) return translate('editor.grant.elsewhere', values);
  return translate('editor.grant.nothing', values);
}

function targetLine(project: EditorProject, file: string, target: TargetReach, translate: Translator): string {
  const resource = fileLink(project.displayRoot, file, target.line, target.resource);
  const scopes = target.scopes.map((scope) => `"${markdownText(scope)}"`).join(', ');
  switch (target.reach) {
    case 'granted':
      return `- ${translate('editor.reach.granted', { resource, scopes })}`;
    case 'grantedElsewhere': {
      const grantedOn = target.grantedOn ?? target.line;
      const through = fileLink(project.displayRoot, file, grantedOn, translate('editor.reach.line', { line: grantedOn + 1 }));
      return `- ${translate('editor.reach.grantedElsewhere', { resource, scopes, through })}`;
    }
    case 'outOfReach':
      return `- ${translate('editor.reach.outOfReach', { resource, scopes })}`;
    case 'unplaced':
      return `- ${translate('editor.reach.unplaced', { resource })}`;
  }
}
