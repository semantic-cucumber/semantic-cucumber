import { serverReading } from '../../../../../../../shell/served/server-request';
import { useLayoutEffect, useState } from 'preact/hooks';
import { boxSceneScreenOf, type SceneScreen } from './box-scene-screen';
import { boxStageOf, type BoxScenario } from './box-stage';
import { zoomScenarioIndexOf, zoomScreenOf } from './cross-lanes';
import { type HeadScenario } from './scenario-head';
import { effectLabelSaidOf, statusSaidOf, systemTypeSaidOf } from '../../../../../../../ui/text/case-labels';
import { pageLabel } from '../../../../../../../../model/judgements/project/front-facet';
import { readableLabel } from '../../../../../../../ui/text/labels';
import type { ViewText } from '../../../../../../../../support/view-text';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { boxContextOf, runOfScenario, statusOfScenario, type BoxModel } from './box-reading';
import { SceneCalls, SceneHttp, SceneOutput, SceneReturn, SceneTile, SceneTriggered, type ShowPayloads } from './SceneParts';
import type { ZoomTarget } from './BoxLanes';

type Viewed = HTMLElement & { shownView?: unknown };

/** The class a run's status gives its mark. */
export function statusClass(status: string | undefined): string {
  return status === 'passed' ? 'st-pass' : status === 'failed' ? 'st-fail' : status ? 'st-other' : '';
}

/** The scene of a scenario, as its Box shows it, worded in the page's language. */
export function sceneOf(scenario: BoxScenario & HeadScenario, read: BoxModel, host: BoxModel, headed: boolean, inline: boolean, translate: (text: ViewText) => string) {
  const run = runOfScenario(scenario, read);
  const stage = boxStageOf(scenario, run, boxContextOf(host, read, headed, inline));
  const scene = boxSceneScreenOf(stage, run, statusOfScenario(scenario, read), inline ? false : headed, host.actorKinds ?? {}, {
    readableLabel,
    pageLabel: (route) => pageLabel(route, host.pages ?? []),
    statusSaid: statusSaidOf,
    typeSaid: systemTypeSaidOf,
    effectLabelSaid: effectLabelSaidOf,
    say: translate,
  });
  return { stage, scene };
}

/** The Box of a scenario of another service, inside a lane: its own columns, its own wires, no lanes of its own. */
function InlineStage({
  scene,
  eventTriggered,
  onPayloads,
}: {
  readonly scene: SceneScreen;
  readonly eventTriggered: boolean;
  readonly onPayloads: ShowPayloads;
}) {
  const { translate } = usePageContext();
  const status = scene.core.status;
  return (
    <>
      <div
        class={`uc-stage uc-stage-inline${scene.returns.length > 0 ? ' has-returns' : ''}`}
        {...(scene.returns.length > 0 ? { style: { '--returns': String(scene.returns.length) } } : {})}
      >
        <svg class="uc-wires uc-wires-inline"></svg>
        <div class={`uc-actorbox${eventTriggered ? ' uc-actorbox-event' : ''}`}>
          <div class="uc-actors">
            <SceneTriggered trigger={scene.trigger} prefix="scene." onPayloads={onPayloads} />
          </div>
        </div>
        <div class="uc-side uc-in">
          <div class="uc-h" {...shownAt('scene.headings.inputs')}>
            {translate(scene.headings.inputs)}
          </div>
          {scene.inputs.length > 0 ? (
            scene.inputs.map((tile, i) => <SceneTile tile={tile} path={`scene.inputs.${i}`} onPayloads={onPayloads} />)
          ) : (
            <div class="uc-empty" {...shownAt('scene.noInput')}>
              {translate(scene.noInput!)}
            </div>
          )}
        </div>
        <div class="uc-core">
          {status ? (
            <span class={`uc-status ${statusClass(status.status)}`} {...shownAt('scene.core.status.label')}>
              {translate(status.label)}
            </span>
          ) : null}
          <div class="uc-core-t" {...shownAt('scene.core.kind')}>
            {translate(scene.core.kind)}
          </div>
          <div class="uc-core-name" {...shownAt('scene.core.name')}>
            {scene.core.name}
          </div>
          <div class="uc-core-sub muted" {...shownAt('scene.core.sub.text')}>
            {scene.core.sub ? scene.core.sub.text : ''}
          </div>
          {scene.http ? <SceneHttp http={scene.http} inline path="scene.http." onPayloads={onPayloads} /> : null}
        </div>
        <div class="uc-side uc-out">
          <div class="uc-h" {...shownAt('scene.headings.outputs')}>
            {translate(scene.headings.outputs)}
          </div>
          {scene.outputs.length > 0 ? (
            scene.outputs.map((output, i) => <SceneOutput output={output} path={`scene.outputs.${i}`} onPayloads={onPayloads} />)
          ) : (
            <div class="uc-empty" {...shownAt('scene.noOutput')}>
              {translate(scene.noOutput!)}
            </div>
          )}
        </div>
        {scene.returns.map((back, i) => (
          <SceneReturn back={back} path={`scene.returns.${i}`} onPayloads={onPayloads} />
        ))}
      </div>
      <SceneCalls scene={scene} path="scene." onPayloads={onPayloads} />
    </>
  );
}

/** The scenarios of the consumer that receive the event, one shown, chosen in a list; reduced, the lane's node again. */
function InlineBox(props: {
  readonly scenarios: readonly (BoxScenario & HeadScenario)[];
  readonly model: BoxModel;
  readonly host: BoxModel;
  readonly target: ZoomTarget;
  readonly headed: boolean;
  readonly onReduce: () => void;
  readonly onPayloads: ShowPayloads;
  readonly onDrawn: () => void;
}) {
  const { translate } = usePageContext();
  const [shown, setShown] = useState(() => zoomScenarioIndexOf(props.scenarios));
  const scenario = props.scenarios[shown]!;
  const { stage, scene } = sceneOf(scenario, props.model, props.host, props.headed, true, translate);
  const zoom = zoomScreenOf(props.scenarios, shown, props.host.project, props.target.service, scene);
  useLayoutEffect(props.onDrawn);
  return (
    <div class="uc-inline" ref={(element) => void (element !== null && ((element as Viewed).shownView = zoom))}>
      <div class="uc-inline-bar" key={shown}>
        <div class="uc-inline-crumb" {...shownAt('crumb.project crumb.service')}>
          {`${zoom.crumb.project} › `}
          <b>{zoom.crumb.service}</b>
        </div>
        <label class="uc-inline-sel" {...shownAt('chooser.label')}>
          {`${translate(zoom.chooser.label)} `}
          <select class="uc-inline-scn" onChange={(event) => setShown(Number((event.currentTarget as HTMLSelectElement).value))}>
            {zoom.chooser.options.map((option, i) => (
              <option value={String(i)} ref={(element) => void element?.toggleAttribute('selected', option.on)} {...shownAt(`chooser.options.${i}.label`)}>
                {`${translate(option.label)}${option.best ? ' ★' : ''}`}
              </option>
            ))}
          </select>
        </label>
        <button type="button" class="uc-inline-close" {...shownAt('chooser.reduce')} onClick={props.onReduce}>
          {translate(zoom.chooser.reduce)}
        </button>
      </div>
      <InlineStage key={shown} scene={zoom.scene} eventTriggered={stage.eventTriggered} onPayloads={props.onPayloads} />
    </div>
  );
}

/** What a lane's service node becomes once clicked: nothing yet, its Box, or the node saying the Box cannot be read. */
type Zoomed =
  | { readonly kind: 'none' }
  | { readonly kind: 'shown'; readonly scenarios: readonly (BoxScenario & HeadScenario)[]; readonly model: BoxModel }
  | { readonly kind: 'unavailable' };

/**
 * A service node of a downstream lane: clicked, the Box of a scenario of that service takes its place, read from its
 * report; the rest of the Box stays as it is.
 */
export function ZoomableService(props: {
  readonly target: ZoomTarget;
  readonly sub: ViewText;
  readonly path: string;
  readonly host: BoxModel;
  readonly headed: boolean;
  readonly onPayloads: ShowPayloads;
  readonly onDrawn: () => void;
}) {
  const { translate, translateKey } = usePageContext();
  const [zoomed, setZoomed] = useState<Zoomed>({ kind: 'none' });
  useLayoutEffect(props.onDrawn, [zoomed.kind]);
  const { target, path } = props;
  if (zoomed.kind === 'shown')
    return (
      <InlineBox
        scenarios={zoomed.scenarios}
        model={zoomed.model}
        host={props.host}
        target={target}
        headed={props.headed}
        onReduce={() => setZoomed({ kind: 'none' })}
        onPayloads={props.onPayloads}
        onDrawn={props.onDrawn}
      />
    );
  const open = () => {
    serverReading(`../model/${target.index === null ? 'undefined' : target.index}`)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<
          BoxModel & { readonly scenarios?: readonly (BoxScenario & HeadScenario & { readonly events?: readonly string[] })[] }
        >;
      })
      .then((model) => {
        const scenarios = (model.scenarios ?? []).filter((scenario) => (scenario.events ?? []).includes(target.event));
        if (scenarios.length > 0) setZoomed({ kind: 'shown', scenarios, model });
      })
      .catch(() => setZoomed({ kind: 'unavailable' }));
  };
  return (
    <button
      type="button"
      class="uc-xcard uc-xcard-svc uc-xcard-zoom"
      data-zoom-idx={target.index === null ? 'undefined' : String(target.index)}
      data-zoom-evt={target.event}
      data-zoom-svc={target.service}
      onClick={open}
    >
      <div class="xc-ic">🖥</div>
      <div class="xc-name" {...shownAt(`${path}.service.name`)}>
        {target.service}
      </div>
      <div class="xc-sub" {...shownAt(`${path}.service.sub`)}>
        {zoomed.kind === 'unavailable' ? translateKey('chain.zoomUnavailable') : translate(props.sub)}
      </div>
    </button>
  );
}
