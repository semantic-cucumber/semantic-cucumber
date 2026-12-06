import { fileURLToPath } from 'node:url';
import type { Translator } from '../../../i18n';
import { composedBox } from './composed-box';
import type { ComposedFeature } from './composed-feature';
import { composedSteps } from './composed-steps';
import { composedTasks } from './composed-tasks';
import { composerObservation } from './composer-observation';
import type { EditorProject } from '../workspace/editor-project';
import { lineRange } from '../workspace/locations';
import type { ComposerView, Location } from '../protocol';
import { taggedUseCaseAt } from './tagged-use-case';
import { useCasesOffered } from './use-cases-offered';
import { workspaceEdit } from '../workspace/workspace-edits';
import type { ObservedScenario } from '../../../model/facts/run/observed-run';

const HEADING = /^\s*[^:]+:\s*(.*)$/;

/**
 * The composer's view of a scenario as written: its steps, its Box, what is left to write; with what its last
 * `run --observe` saw, or the offer to run it while plain steps are left to migrate.
 */
export function composerView(project: EditorProject, feature: ComposedFeature, translate: Translator, observed?: ObservedScenario): ComposerView {
  const steps = composedSteps(project, feature, translate);
  const views = steps.map(({ view }) => view);
  const read = observed === undefined ? undefined : composerObservation(views, observed, feature.scenario.assignments ?? [], translate, feature.scenario.detached ?? []);
  const badgeOf = (line: number, fromBackground: boolean) => read?.badges.find((badge) => badge.line === line && badge.fromBackground === fromBackground);
  return {
    title: HEADING.exec(feature.scenario.text.split('\n')[0] ?? '')?.[1]?.trim() ?? '',
    steps: views.map((view) => {
      const badge = badgeOf(view.line, view.fromBackground);
      return badge === undefined ? view : { ...view, badge: { blocking: badge.blocking, proposed: badge.proposed } };
    }),
    box: composedBox(steps, translate),
    tasks: composedTasks(project, steps, translate),
    write: translate(feature.replaces ? 'editor.composer.write.update' : 'editor.composer.write.add'),
    ...(read === undefined ? {} : { observation: read.observation }),
    ...(read === undefined && views.some((view) => view.state === 'plain') ? { observe: observeOffer(project, feature, views, translate) } : {}),
  };
}

/**
 * The run offered, naming the use case the scenario tests: the one its When plays, else the one its `@use-case` tag
 * names — a When an event triggers performs none. Neither, the use cases to say which one first.
 */
function observeOffer(project: EditorProject, feature: ComposedFeature, views: ComposerView['steps'], translate: Translator): NonNullable<ComposerView['observe']> {
  const label = translate('editor.observe.run');
  const when = views.find((view) => view.keyword === 'When' && !view.fromBackground);
  if (when === undefined) return { label };
  const tagged = taggedUseCaseAt(feature.text, feature.start);
  const playing = when.useCase?.name.text ?? (tagged === undefined ? undefined : (project.action(tagged)?.description ?? tagged));
  return playing === undefined ? { label, useCases: useCasesOffered(project, fileURLToPath(feature.uri)) } : { label, playing };
}

/** The edit that writes the scenario into its feature, and where its heading then stands. */
export function composerWrite(feature: ComposedFeature): { edit: unknown; scenario: Location } {
  return { edit: workspaceEdit([{ uri: feature.uri, before: feature.written, after: feature.text }]), scenario: { uri: feature.uri, range: lineRange(feature.start) } };
}
