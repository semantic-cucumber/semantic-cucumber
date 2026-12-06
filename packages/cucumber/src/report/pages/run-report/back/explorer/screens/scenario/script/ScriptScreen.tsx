import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { scriptScreenOf, type ScriptScreen as ScriptView } from './script-view';

import { statusSaidOf } from '../../../../../../../ui/text/case-labels';
import { useExplorerScenario } from '../../../store/use-explorer';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { useCommand } from '../../../../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { GherkinScript } from './GherkinScript';
import { LINK_SCRIPT_COMMAND } from './script-commands';
import { linkStepsToNodes } from './step-links';

type ScriptScenario = Parameters<typeof scriptScreenOf>[0];

/**
 * The scenario the explorer shows, as written, under its Box: shown with the Box only, the last one drawn there kept under
 * another view, each scenario drawn anew. Its steps light the Box's nodes they touch, laid again as either is drawn.
 */
export function ScriptScreen({ view: model }: { readonly view: ReportModel }) {
  const { translate } = usePageContext();
  const heading = useRef<HTMLHeadingElement>(null);
  const drawn = useRef<{ readonly key: string; readonly screen: ScriptView } | null>(null);
  const unlink = useRef<() => void>(() => undefined);
  const shown = useExplorerScenario(model);
  const scenario = shown !== null && shown.view === 'box' ? (shown.scenario as ScriptScenario | undefined) : undefined;
  if (scenario !== undefined)
    drawn.current = {
      key: runKeyOf(scenario),
      screen: scriptScreenOf(
        scenario,
        model.execution?.byScenario[runKeyOf(scenario)] as never,
        { apis: model.apis ?? [], actorKinds: model.actorKinds ?? {} },
        false,
        statusSaidOf,
      ),
    };
  const container = () => heading.current?.parentElement;
  const link = () => {
    unlink.current();
    unlink.current = () => undefined;
    const script = container();
    const box = document.getElementById('usecaseBox');
    if (script && !script.hidden && box) unlink.current = linkStepsToNodes(script, box, document.getElementById('ucCore'));
  };
  useCommand(LINK_SCRIPT_COMMAND, link);
  useLayoutEffect(() => {
    const script = container();
    if (script && drawn.current !== null) Object.assign(script, { shownView: drawn.current.screen, hidden: scenario === undefined });
    link();
  });
  const kept = drawn.current;
  if (kept === null) return null;
  return (
    <>
      <h2 class="scn-section-h" ref={heading} {...shownAt('heading')}>
        {kept.screen.heading && translate(kept.screen.heading)}
      </h2>
      <GherkinScript key={kept.key} script={kept.screen} />
    </>
  );
}
