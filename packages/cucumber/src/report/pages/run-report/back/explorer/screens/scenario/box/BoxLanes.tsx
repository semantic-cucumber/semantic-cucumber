import type { ComponentChildren } from 'preact';
import type { DownstreamLaneShown, LanePayload, LanesScreen, UpstreamLaneShown } from './cross-lanes';
import { effectLabelSaidOf } from '../../../../../../../ui/text/case-labels';
import type { ViewText } from '../../../../../../../../support/view-text';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { encodedPayloads, type ShowPayloads } from './SceneParts';

const FAMILY_ICON: Readonly<Record<string, string>> = { push: '🔌', event: '📨', mail: '✉️', database: '🗄️', cache: '🔑', partner: '↗', ui: '🔔' };

/** A node of a lane: what it shows, the payloads its badge stands for. */
interface LaneCard {
  readonly name: ViewText;
  readonly sub: ViewText;
  readonly event?: string;
  readonly tip?: string;
  readonly payloads?: readonly unknown[] | null;
  readonly payloadBadge?: string | null;
}

/** A node of a lane: a link to a service, a card a click opens the payloads of, or a node that only says. */
function LaneNode(props: {
  readonly icon: string;
  readonly card: LaneCard;
  readonly path: string;
  readonly className?: string;
  readonly href?: string;
  readonly opened?: readonly unknown[] | null;
  readonly onPayloads: ShowPayloads;
}) {
  const { translate } = usePageContext();
  const { card, path } = props;
  const carried = card.payloads && card.payloads.length ? card.payloads : null;
  const className = `uc-xcard ${props.className ?? ''}${carried ? ' uc-card-cl' : ''}`;
  const tip = card.tip ? { title: card.tip, 'data-shown-title': `${path}.tip` } : {};
  const inner = (
    <>
      <div class="xc-ic">{props.icon}</div>
      {card.event ? (
        <div class="xc-evt" {...shownAt(`${path}.event`)}>
          {card.event}
        </div>
      ) : null}
      <div class="xc-name" {...shownAt(`${path}.name`)}>
        {translate(card.name)}
      </div>
      <div class="xc-sub" {...shownAt(`${path}.sub`)}>
        {translate(card.sub)}
      </div>
      {card.payloadBadge ? (
        <div class="xc-sub" style="color:var(--brand)" {...shownAt(`${path}.payloadBadge`)}>
          {card.payloadBadge}
        </div>
      ) : null}
    </>
  );
  if (props.href !== undefined)
    return (
      <a class={className} href={props.href} {...tip}>
        {inner}
      </a>
    );
  if (carried)
    return (
      <div class={className} data-pl={encodedPayloads(props.opened)} {...tip} onClick={() => props.onPayloads(props.opened)}>
        {inner}
      </div>
    );
  return (
    <div class={className} {...tip}>
      {inner}
    </div>
  );
}

/** A lane's payloads as the dialog shows them, their summaries said. */
function payloadsSaid(payloads: readonly LanePayload[] | null, translate: (text: ViewText) => string): readonly Record<string, unknown>[] | null {
  return payloads ? payloads.map((payload) => ({ ...payload, summary: translate(payload.summary as ViewText) })) : null;
}

/** The service a lane reaches: a click shows its Box in place of the node. */
export interface ZoomTarget {
  readonly index: number | null;
  readonly event: string;
  readonly service: string;
}

/** Downstream: the event received by its consumer, torn from our output, the consumer, its reactions, then what it relays on. */
function DownstreamFlow(props: {
  readonly lane: DownstreamLaneShown;
  readonly path: string;
  readonly onPayloads: ShowPayloads;
  readonly serviceOf: (target: ZoomTarget, sub: ViewText, path: string) => ComponentChildren;
}) {
  const { translate } = usePageContext();
  const { lane, path } = props;
  return (
    <>
      <LaneNode
        icon="📥"
        card={lane.input}
        path={`${path}.input`}
        className="uc-xcard-torn"
        opened={payloadsSaid(lane.input.payloads, translate)}
        onPayloads={props.onPayloads}
      />
      {props.serviceOf({ index: lane.service.index, event: lane.service.event, service: lane.service.name }, lane.service.sub, path)}
      {lane.reactions.map((reaction, i) => (
        <LaneNode
          icon={FAMILY_ICON[reaction.family] || '•'}
          card={reaction}
          path={`${path}.reactions.${i}`}
          className={reaction.neverSeen ? 'uc-card-np' : ''}
          opened={
            payloadsSaid(reaction.payloads, translate)?.map((payload) => ({ ...payload, system: translate(effectLabelSaidOf(payload['system'] as string)) })) ?? null
          }
          onPayloads={props.onPayloads}
        />
      ))}
      {lane.onward.map((next, i) => (
        <DownstreamFlow lane={next} path={`${path}.onward.${i}`} onPayloads={props.onPayloads} serviceOf={props.serviceOf} />
      ))}
    </>
  );
}

/** Upstream: the producer, then its output torn from our trigger. */
function UpstreamFlow({ lane, path, onPayloads }: { readonly lane: UpstreamLaneShown; readonly path: string; readonly onPayloads: ShowPayloads }) {
  const { translate } = usePageContext();
  return (
    <div class="uc-xflow">
      <LaneNode
        icon="🖥"
        card={{ name: lane.service.name, sub: lane.service.sub }}
        path={`${path}.service`}
        href={`../service/${lane.service.index === null ? 'undefined' : lane.service.index}`}
        className="uc-xcard-svc"
        onPayloads={onPayloads}
      />
      <LaneNode
        icon="📤"
        card={lane.output}
        path={`${path}.output`}
        className="uc-xcard-torn"
        opened={payloadsSaid(lane.output.payloads, translate)}
        onPayloads={onPayloads}
      />
    </div>
  );
}

type Viewed = HTMLElement & { shownView?: unknown };

/** What the lanes' parts lend the guards of the page: the screen they were drawn from. */
function viewedBy(screen: LanesScreen): (element: Element | null) => void {
  return (element) => {
    if (element !== null) (element as Viewed).shownView = screen;
  };
}

/** The lane towards where the event came from, folded until asked. */
export function UpstreamLanes({ screen, shown, onPayloads }: { readonly screen: LanesScreen; readonly shown: boolean; readonly onPayloads: ShowPayloads }) {
  if (screen.upstream.length === 0) return null;
  return (
    <div class="uc-xu" hidden={!shown} ref={viewedBy(screen)}>
      {screen.upstream.map((lane, i) => (
        <UpstreamFlow lane={lane} path={`upstream.${i}`} onPayloads={onPayloads} />
      ))}
    </div>
  );
}

/** The lanes towards the services the scenario's events reach, folded until asked. */
export function DownstreamLanes(props: {
  readonly screen: LanesScreen;
  readonly shown: boolean;
  readonly onPayloads: ShowPayloads;
  readonly serviceOf: (target: ZoomTarget, sub: ViewText, path: string) => ComponentChildren;
}) {
  const { screen } = props;
  if (screen.downstream.length === 0) return null;
  return (
    <div class="uc-xs" hidden={!props.shown} ref={viewedBy(screen)}>
      {screen.downstream.map((lane, i) => (
        <div class="uc-xflow">
          <DownstreamFlow lane={lane} path={`downstream.${i}`} onPayloads={props.onPayloads} serviceOf={props.serviceOf} />
        </div>
      ))}
    </div>
  );
}

/** The button that unfolds a lane: the possible outputs beside the outputs, the origin beside the trigger. */
export function RevealButton(props: { readonly screen: LanesScreen; readonly direction: 'down' | 'up'; readonly onReveal: () => void }) {
  const { translate } = usePageContext();
  const text = props.screen.reveal[props.direction];
  if (text === null) return null;
  return (
    <button
      type="button"
      class="xs-reveal"
      data-xs-reveal={props.direction}
      {...shownAt(`reveal.${props.direction}`)}
      ref={viewedBy(props.screen)}
      onClick={props.onReveal}
    >
      {translate(text)}
    </button>
  );
}
