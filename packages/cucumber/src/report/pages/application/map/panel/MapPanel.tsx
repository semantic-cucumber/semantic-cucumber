import type { ArrowScenarios, CallPanel } from './call-panel-reading';
import type { EventPanel, ReceiverShown, TrunkPanel } from './event-panel-reading';
import type { HolesPanel, ServicePanel, LinkGroupKey } from './service-panel-reading';
import type { FlagList } from '../application-map-screen-view';
import type { IncomingDetail, UncalledDetail } from './call-details-view';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { FlowLine, LinkButton, Payload, Proof, ScenarioWidget, type PanelGestures } from './MapPanelParts';

/** What the side panel tells, by what the reader clicked. */
export type PanelContent =
  | { readonly kind: 'event'; readonly said: EventPanel; readonly scenarios: ArrowScenarios }
  | { readonly kind: 'call'; readonly said: CallPanel; readonly scenarios: ArrowScenarios; readonly samples: number }
  | { readonly kind: 'trunk'; readonly said: TrunkPanel; readonly ids: readonly string[] }
  | { readonly kind: 'uncalled'; readonly told: UncalledDetail<string> }
  | { readonly kind: 'incoming'; readonly told: IncomingDetail<string> }
  | { readonly kind: 'service'; readonly said: ServicePanel; readonly ids: Readonly<Record<LinkGroupKey, readonly string[]>> }
  | { readonly kind: 'holes'; readonly said: HolesPanel }
  | { readonly kind: 'flags' };

/** The panel beside the map: what the arrow, the service or the list clicked tells. */
export function MapPanelContent({
  content,
  flagLists,
  gestures,
}: {
  readonly content: PanelContent;
  readonly flagLists: readonly FlagList[];
  readonly gestures: PanelGestures;
}) {
  switch (content.kind) {
    case 'event':
      return <EventTold said={content.said} scenarios={content.scenarios} gestures={gestures} />;
    case 'call':
      return <CallTold said={content.said} scenarios={content.scenarios} samples={content.samples} gestures={gestures} />;
    case 'trunk':
      return (
        <>
          <h3 {...shownAt('arrow.trunk.title')}>{content.said.title}</h3>
          <p {...shownAt('arrow.trunk.said')}>{content.said.said}</p>
          <ul class="amap-service-links">
            {content.said.links.map((link, at) => (
              <li>
                <LinkButton id={content.ids[at]!} link={link} path={`arrow.trunk.links.${at}`} gestures={gestures} />
              </li>
            ))}
          </ul>
        </>
      );
    case 'uncalled':
      return (
        <>
          <h3 {...shownAt('arrow.uncalled.title')}>{content.told.title}</h3>
          {content.told.said.map((said, at) => (
            <p {...shownAt(`arrow.uncalled.said.${at}`)}>{said}</p>
          ))}
          <ul class="amap-uncalled-routes">
            {content.told.routes.map((route, at) => (
              <li>
                <code {...shownAt(`arrow.uncalled.routes.${at}.route`)}>{route.route}</code>
                <ul>
                  {route.scenarios.map((title, rank) => (
                    <li {...shownAt(`arrow.uncalled.routes.${at}.scenarios.${rank}`)}>{title}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      );
    case 'incoming':
      return (
        <>
          <h3 {...shownAt('arrow.incoming.title')}>{content.told.title}</h3>
          {content.told.said.map((said, at) => (
            <p {...shownAt(`arrow.incoming.said.${at}`)}>{said}</p>
          ))}
          <ul class="call-routes">
            {content.told.eventIds.map((eventId, at) => (
              <li {...shownAt(`arrow.incoming.eventIds.${at}`)}>{eventId}</li>
            ))}
          </ul>
        </>
      );
    case 'service':
      return <ServiceTold said={content.said} ids={content.ids} gestures={gestures} />;
    case 'holes':
      return <HolesTold said={content.said} gestures={gestures} />;
    case 'flags':
      return <FlagLists lists={flagLists} />;
  }
}

/** What the map cannot draw, each list under its title. */
export function FlagLists({ lists }: { readonly lists: readonly FlagList[] }) {
  const { translate } = usePageContext();
  return (
    <>
      {lists.map((list, index) => (
        <div class="map-flags">
          <h3 {...shownAt(`board.flagLists.${index}.title`)}>{translate(list.title)}</h3>
          <ul>
            {list.lines.map((line, rank) => (
              <li {...shownAt(`board.flagLists.${index}.lines.${rank}`)}>{translate(line)}</li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** What an event arrow carried, from both ends: two suites, two fixtures, their difference is the contract drift. */
function EventTold({ said, scenarios, gestures }: { readonly said: EventPanel; readonly scenarios: ArrowScenarios; readonly gestures: PanelGestures }) {
  const path = 'arrow.event';
  return (
    <>
      <h3 {...shownAt(`${path}.title`)}>{said.title}</h3>
      <ScenarioWidget said={scenarios} gestures={gestures} />
      <p class="amap-received-count" {...shownAt(`${path}.count`)}>
        {said.count}
      </p>
      {said.causes === null ? null : (
        <div class="amap-causes">
          <h4 class="amap-causes-title" {...shownAt(`${path}.causes.title`)}>
            {said.causes.title}
          </h4>
          {said.causes.paths.map((steps, at) => (
            <ol class="call-flow">
              {steps.map((step, rank) => (
                <FlowLine text={step.text} depth={step.depth} mark={{ lit: true }} path={`${path}.causes.paths.${at}.${rank}.text`} />
              ))}
            </ol>
          ))}
        </div>
      )}
      {said.proof ? <Proof proof={said.proof} path={`${path}.proof`} /> : null}
      {said.receivers ? (
        <ul class="amap-receivers" data-arrow={said.receivers.key}>
          {said.receivers.groups.map((group, at) => (
            <li>
              <span class="amap-use-case" {...shownAt(`${path}.receivers.groups.${at}.useCase`)}>
                {group.useCase}
              </span>
              <div class="amap-receiver-list">
                {group.scenarios.map((scenario, rank) => (
                  <Receiver scenario={scenario} path={`${path}.receivers.groups.${at}.scenarios.${rank}`} gestures={gestures} />
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div class="amap-payloads">
          <Payload className="amap-published" payload={said.carried!.published} path={`${path}.carried.published`} />
          {said.carried!.received ? <Payload className="amap-received" payload={said.carried!.received} path={`${path}.carried.received`} /> : null}
        </div>
      )}
    </>
  );
}

/** A receiver's scenario fed the event, folded: what it is fed, set against what the emitter publishes. */
function Receiver({ scenario, path, gestures }: { readonly scenario: ReceiverShown; readonly path: string; readonly gestures: PanelGestures }) {
  return (
    <details class={`amap-receiver ${scenario.status}`} data-receiver={String(scenario.index)} open={scenario.open}>
      <summary {...shownAt(`${path}.title`)}>{scenario.title}</summary>
      {scenario.note !== null ? (
        <p class="amap-receiver-note" {...shownAt(`${path}.note`)}>
          {scenario.note}
        </p>
      ) : null}
      {scenario.differences === null ? null : (
        <details class="amap-differences">
          <summary {...shownAt(`${path}.differences.title`)}>{scenario.differences.title}</summary>
          <ul>
            {scenario.differences.items.map((difference, at) => (
              <li
                data-path={difference.path}
                tabindex={0}
                role="button"
                {...shownAt(`${path}.differences.items.${at}.said`)}
                onClick={(event) => gestures.showDifference(event.currentTarget as HTMLElement)}
              >
                {difference.said}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div class="amap-payloads">
        <Payload className="amap-published" payload={scenario.published} path={`${path}.published`} />
        <Payload className="amap-received" payload={scenario.received} path={`${path}.received`} />
      </div>
    </details>
  );
}

/** What an HTTP arrow carried: its routes, the requests of the one picked, the flow its calls start. */
function CallTold({
  said,
  scenarios,
  samples,
  gestures,
}: {
  readonly said: CallPanel;
  readonly scenarios: ArrowScenarios;
  readonly samples: number;
  readonly gestures: PanelGestures;
}) {
  return (
    <>
      <h3 {...shownAt('arrow.call.title')}>{said.title}</h3>
      <ScenarioWidget said={scenarios} gestures={gestures} />
      {said.said.map((line, at) => (
        <p {...shownAt(`arrow.call.said.${at}`)}>{line}</p>
      ))}
      {said.proof ? <Proof proof={said.proof} path="arrow.call.proof" /> : null}
      <ul class="call-routes">
        {said.routes.map((route, at) => (
          <li class={route.verdict} {...shownAt(`arrow.call.routes.${at}.text`)}>
            {route.button === null ? (
              route.text
            ) : (
              <button
                type="button"
                class={`call-route${route.button.picked ? ' on' : ''}`}
                data-route={String(at)}
                aria-pressed={route.button.picked ? 'true' : 'false'}
                onClick={() => gestures.pickRoute(at)}
              >
                {route.text}
              </button>
            )}
          </li>
        ))}
      </ul>
      <div class="call-samples" key={samples}>
        {said.samples.map((sample, at) => {
          const path = `arrow.call.samples.${at}`;
          return (
            <details class="call-sample" open={sample.open}>
              <summary {...shownAt(`${path}.title`)}>{sample.title}</summary>
              <div class="amap-payloads">
                <Payload className="amap-published" payload={sample.sent} path={`${path}.sent`} />
                <Payload className="amap-received" payload={sample.answered} path={`${path}.answered`} />
              </div>
            </details>
          );
        })}
      </div>
      {said.flow ? (
        <>
          <h4 class="call-flow-title" {...shownAt('arrow.call.flow.title')}>
            {said.flow.title}
          </h4>
          <ol class="call-flow">
            {said.flow.steps.map((step, at) => (
              <FlowLine text={step.text} depth={step.depth} mark={step.mark} path={`arrow.call.flow.steps.${at}.text`} />
            ))}
          </ol>
        </>
      ) : null}
    </>
  );
}

/** A service's links, by what it does with them, each one click from its own panel. */
function ServiceTold({
  said,
  ids,
  gestures,
}: {
  readonly said: ServicePanel;
  readonly ids: Readonly<Record<LinkGroupKey, readonly string[]>>;
  readonly gestures: PanelGestures;
}) {
  return (
    <>
      <h3 {...shownAt('service.title')}>{said.title}</h3>
      <p {...shownAt('service.said')}>{said.said}</p>
      {said.none !== null ? (
        <p class="amap-none-payload" {...shownAt('service.none')}>
          {said.none}
        </p>
      ) : (
        said.groups.map((group, at) => (
          <>
            <h4 {...shownAt(`service.groups.${at}.title`)}>{group.title}</h4>
            <ul class="amap-service-links">
              {group.links.map((link, rank) => (
                <li>
                  <LinkButton id={ids[group.key][rank]!} link={link} path={`service.groups.${at}.links.${rank}`} gestures={gestures} />
                </li>
              ))}
            </ul>
          </>
        ))
      )}
    </>
  );
}

/** What no test plays yet, each hole one click from its arrow. */
function HolesTold({ said, gestures }: { readonly said: HolesPanel; readonly gestures: PanelGestures }) {
  return (
    <>
      <h3 {...shownAt('holes.title')}>{said.title}</h3>
      {said.groups.map((group, at) => (
        <>
          <h4 {...shownAt(`holes.groups.${at}.heading`)}>{group.heading}</h4>
          <ul class="amap-holes">
            {group.holes.map((hole, rank) => (
              <li>
                <button
                  type="button"
                  class="amap-hole"
                  data-hole={String(hole.index)}
                  {...(hole.chosen ? { 'aria-current': 'true' } : {})}
                  {...shownAt(`holes.groups.${at}.holes.${rank}.line`)}
                  onClick={() => gestures.lookAtHole(hole.index)}
                >
                  {hole.line}
                </button>
              </li>
            ))}
          </ul>
        </>
      ))}
    </>
  );
}
