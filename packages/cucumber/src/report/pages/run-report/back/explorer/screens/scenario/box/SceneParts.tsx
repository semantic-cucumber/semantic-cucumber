import type { CallsSection, UnverifiedSection, HandlersNote, SceneAbsenceShown, SceneReturnShown, SceneScreen, SceneTileShown, SceneTrigger } from './box-scene-screen';
import type { TileState } from './box-stage';
import type { CatalogText } from '../../../../../../../../support/view-text';
import type { OutputCheck } from '../../../../../../../../model/judgements/project/outputs/output-check';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { FamilyIcon } from '../../../../../../../ui/components/FamilyIcon';
import { ActorIcon, EventIcon } from './BoxIcons';
import { isDataFamily } from '../../../../../../../ui/families';

/** A payload as the page carries it on the element a click opens it from. */
export function encodedPayloads(payloads: unknown): string {
  return encodeURIComponent(JSON.stringify(payloads));
}

/** How the page shows what a Box's tile lacks or brings, by the dialog of its payloads. */
export type ShowPayloads = (payloads: unknown) => void;

export function familyClass(family: string): string {
  if (family === 'mail') return 'fam-mail';
  if (family === 'event') return 'fam-evt';
  if (isDataFamily(family)) return 'fam-base';
  if (family === 'ui') return 'fam-ui';
  return 'fam-part';
}

const TILE_STATE_CLASS: Readonly<Record<TileState, string>> = {
  plain: '',
  down: ' uc-card-down',
  notProduced: ' uc-card-np',
  failed: ' uc-card-fail',
  unasserted: ' uc-card-obs',
  observed: '',
  notMigrated: ' uc-card-notmig',
  otherReaction: ' uc-card-other',
  seeded: ' uc-card-seed',
  read: ' uc-card-read',
  undeclared: ' uc-card-undeclared',
  undeclaredOther: ' uc-card-undeclared uc-card-other',
  unmocked: ' uc-card-unmocked',
  unplayed: ' uc-card-unplayed',
};

const ABSENCE_CHECK_CLASS: Readonly<Record<OutputCheck, string>> = { verified: '', broken: ' uc-card-fail', unplayed: ' uc-card-unplayed' };

/** A system the scenario reads or writes: its name, how it is reached, its type, what the step says of it. */
export function SceneTile({ tile, path, onPayloads }: { readonly tile: SceneTileShown; readonly path: string; readonly onPayloads: ShowPayloads }) {
  const { translate } = usePageContext();
  const carried = tile.payloads.length > 0;
  return (
    <div
      class={`uc-card ${familyClass(tile.family) + TILE_STATE_CLASS[tile.state]}${carried ? ' uc-card-cl' : ''}`}
      title={tile.system}
      data-system={tile.system}
      {...(tile.key === undefined ? {} : { 'data-key': tile.key })}
      {...(carried ? { 'data-pl': encodedPayloads(tile.payloads), onClick: () => onPayloads(tile.payloads) } : {})}
    >
      <div class="uc-card-head">
        <FamilyIcon family={tile.family} />
        <div class="uc-card-titles">
          <div class="uc-card-name" {...shownAt(`${path}.title`)}>
            {tile.title}
          </div>
          {tile.sub ? (
            <div class="uc-card-view" {...shownAt(`${path}.sub`)}>
              {tile.sub}
            </div>
          ) : null}
          {tile.operation ? (
            <div class="uc-card-op" title={tile.operation.title} data-shown-title={`${path}.operation.title`} {...shownAt(`${path}.operation.text`)}>
              {tile.operation.text}
            </div>
          ) : null}
        </div>
      </div>
      <div class="uc-card-type" {...shownAt(`${path}.type`)}>
        {translate(tile.type)}
      </div>
      {tile.label !== null ? (
        <div class="uc-card-lbl" {...shownAt(`${path}.label`)}>
          {translate(tile.label)}
        </div>
      ) : null}
      {tile.payloadBadge ? (
        <div class="uc-card-pl" {...shownAt(`${path}.payloadBadge`)}>
          {tile.payloadBadge}
        </div>
      ) : null}
    </div>
  );
}

/** An output: a system written, or what the scenario checked it did not do. */
export function SceneOutput({
  output,
  path,
  onPayloads,
}: {
  readonly output: SceneTileShown | SceneAbsenceShown;
  readonly path: string;
  readonly onPayloads: ShowPayloads;
}) {
  const { translate } = usePageContext();
  if (output.kind !== 'absence') return <SceneTile tile={output} path={path} onPayloads={onPayloads} />;
  return (
    <div
      class={`uc-card uc-card-absent${ABSENCE_CHECK_CLASS[output.check]} ${familyClass(output.family)}`}
      title={translate(output.label)}
      data-shown-title={`${path}.label`}
      data-system={output.system}
    >
      <FamilyIcon family={output.family} />
      <div class="uc-card-name" {...shownAt(`${path}.title`)}>
        {output.title}
      </div>
      {output.sub ? (
        <div class="uc-card-view" {...shownAt(`${path}.sub`)}>
          {output.sub}
        </div>
      ) : null}
      <div class="uc-card-type" {...shownAt(`${path}.state`)}>
        {translate(output.state)}
      </div>
      <div class="uc-card-lbl" {...shownAt(`${path}.label`)}>
        {translate(output.label)}
      </div>
    </div>
  );
}

/** What starts the scenario: its actors, the event it receives, the requests a draft makes, or nobody known. */
export function SceneTriggered({
  trigger,
  prefix = '',
  onPayloads,
}: {
  readonly trigger: SceneTrigger;
  readonly prefix?: string;
  readonly onPayloads: ShowPayloads;
}) {
  const { translate } = usePageContext();
  if ('actors' in trigger)
    return (
      <>
        {trigger.actors.map((actor, i) => (
          <div class="uc-actorcard">
            <ActorIcon icon={actor.icon} />
            <div class="uc-card-name" {...shownAt(`${prefix}trigger.actors.${i}.name`)}>
              {actor.name}
            </div>
            {actor.kind !== null ? (
              <div class="uc-card-type" {...shownAt(`${prefix}trigger.actors.${i}.kind`)}>
                {translate(actor.kind)}
              </div>
            ) : null}
          </div>
        ))}
      </>
    );
  if ('event' in trigger) {
    const payloads = trigger.payloads
      ? trigger.payloads.map((payload) => ({ ...(payload as object), summary: translate((payload as { summary: never }).summary) }))
      : null;
    return (
      <div
        class={`uc-actorcard uc-actorcard-event${payloads ? ' uc-card-cl' : ''}`}
        {...(payloads ? { 'data-pl': encodedPayloads(payloads), onClick: () => onPayloads(payloads) } : {})}
      >
        <EventIcon />
        <div class="uc-card-name" {...shownAt(`${prefix}trigger.event`)}>
          {trigger.event}
        </div>
        <div class="uc-card-type" {...shownAt(`${prefix}trigger.label`)}>
          {translate(trigger.label)}
        </div>
        {payloads ? <div class="uc-card-pl">◉ payload</div> : null}
      </div>
    );
  }
  if ('requests' in trigger)
    return (
      <>
        {trigger.requests.map((request, i) => (
          <div class="uc-actorcard uc-actorcard-request">
            <code class="uc-request" {...shownAt(`${prefix}trigger.requests.${i}.line`)}>
              {request.line}
            </code>
            <span class="uc-request-use-case" {...shownAt(`${prefix}trigger.requests.${i}.useCase`)}>
              {translate(request.useCase)}
            </span>
          </div>
        ))}
      </>
    );
  return (
    <div class="uc-empty" {...shownAt(`${prefix}trigger.unknown`)}>
      {translate(trigger.unknown)}
    </div>
  );
}

/** The calls the scenario made outside its declared systems, folded, each with its payloads when there are some. */
export function CallsSectioned(props: {
  readonly section: CallsSection | null;
  readonly path: string;
  readonly details: string;
  readonly why: string;
  readonly onPayloads?: ShowPayloads;
}) {
  const { translate } = usePageContext();
  const { section, path } = props;
  if (section === null) return null;
  return (
    <details class={props.details}>
      <summary {...shownAt(`${path}.title`)}>{translate(section.title)}</summary>
      <p class={props.why} {...shownAt(`${path}.why`)}>
        {translate(section.why)}
      </p>
      <CallLines calls={section.calls} path={`${path}.calls`} {...(props.onPayloads ? { onPayloads: props.onPayloads } : {})} />
    </details>
  );
}

function CallLines(props: { readonly calls: CallsSection['calls']; readonly path: string; readonly onPayloads?: ShowPayloads }) {
  const { translate } = usePageContext();
  return (
    <ul>
      {props.calls.map((call, i) => (
        <li
          {...(call.payloads
            ? {
                class: 'uc-card-cl',
                'data-pl': encodedPayloads(call.payloads),
                ...(props.onPayloads ? { onClick: () => props.onPayloads!(call.payloads) } : {}),
              }
            : {})}
          {...(call.label !== null ? shownAt(`${props.path}.${i}.label`) : {})}
        >
          {call.label !== null ? `${call.label} ` : null}
          <code {...shownAt(`${props.path}.${i}.line`)}>{call.line}</code>{' '}
          <span class="muted" {...shownAt(`${props.path}.${i}.times`)}>
            {translate(call.times)}
          </span>
          {call.payloads ? (
            <span class="holes-list__open" aria-hidden="true">
              ↗
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The calls a front observed without verifying them, folded, each kind under the moment it was seen at. */
function UnverifiedSectioned({ section, path }: { readonly section: UnverifiedSection | null; readonly path: string }) {
  const { translate } = usePageContext();
  if (section === null) return null;
  return (
    <details class="uc-undeclared uc-unverified">
      <summary {...shownAt(`${path}.title`)}>{translate(section.title)}</summary>
      <p class="uc-undeclared-why" {...shownAt(`${path}.why`)}>
        {translate(section.why)}
      </p>
      {section.groups.map((group, at) => (
        <>
          <div class="uc-unverified-kind" {...shownAt(`${path}.groups.${at}.label`)}>
            {translate(group.label)}
          </div>
          <CallLines calls={group.calls} path={`${path}.groups.${at}.calls`} />
        </>
      ))}
    </details>
  );
}

/** The reader alone knows whether other handlers listen to the event; the list only when the run saw unchecked effects. */
export function SeveralHandlers({ note }: { readonly note: HandlersNote }) {
  const { translate } = usePageContext();
  const sentence = (
    <p {...shownAt('handlers.text')}>
      <strong {...shownAt('handlers.question')}>{translate(note.question)}</strong>
      {` ${translate(note.text)}`}
    </p>
  );
  return (
    <div class="uc-restricted">
      {sentence}
      {note.items === null ? null : (
        <ul>
          {note.items.map((item, i) => (
            <li {...shownAt(`handlers.items.${i}`)}>{translate(item)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function UnmockedQueriesNote({ note }: { readonly note: CatalogText }) {
  const { translate } = usePageContext();
  return (
    <div class="uc-restricted">
      <p {...shownAt('unmocked')}>{translate(note)}</p>
    </div>
  );
}

/** The calls of a scene that are none of its tiles: undeclared, observed on a front without being verified, served by a static mapping. */
export function SceneCalls(props: {
  readonly scene: { readonly undeclaredCalls: CallsSection | null; readonly unverifiedCalls: UnverifiedSection | null; readonly staticCalls: CallsSection | null };
  readonly path: string;
  readonly onPayloads?: ShowPayloads;
}) {
  const { scene, path } = props;
  return (
    <>
      <CallsSectioned section={scene.undeclaredCalls} path={`${path}undeclaredCalls`} details="uc-undeclared" why="uc-undeclared-why" />
      <UnverifiedSectioned section={scene.unverifiedCalls} path={`${path}unverifiedCalls`} />
      <CallsSectioned
        section={scene.staticCalls}
        path={`${path}staticCalls`}
        details="uc-undeclared uc-static"
        why="uc-undeclared-why uc-static-why"
        {...(props.onPayloads ? { onPayloads: props.onPayloads } : {})}
      />
    </>
  );
}

/** What comes back from an output to the use case: its status on the dashed wire, the whole exchange behind a click. */
export function SceneReturn({ back, path, onPayloads }: { readonly back: SceneReturnShown; readonly path: string; readonly onPayloads: ShowPayloads }) {
  const { translate } = usePageContext();
  return (
    <button
      type="button"
      class={`uc-return ${back.tone === 'down' ? 'uc-return-down' : `http-${back.tone}`}`}
      data-return-system={back.system}
      {...(back.key === undefined ? {} : { 'data-return-key': back.key })}
      title={translate(back.title)}
      data-shown-title={`${path}.title`}
      data-pl={encodedPayloads(back.payloads)}
      onClick={() => onPayloads(back.payloads)}
      {...shownAt(`${path}.label`)}
    >
      {translate(back.label)}
    </button>
  );
}

export function SceneHttp({ http, inline, path, onPayloads }: { readonly http: NonNullable<SceneScreen['http']>; readonly inline: boolean; readonly path: string; readonly onPayloads: ShowPayloads }) {
  const { translate } = usePageContext();
  const Part = inline ? 'span' : 'div';
  const { payloads } = http;
  const opens = payloads === undefined ? {} : { 'data-pl': encodedPayloads(payloads), onClick: () => onPayloads(payloads) };
  const codes = http.codes.map((code, i) => (
    <Part class={`uc-http-c http-${code.tone}`} {...shownAt(`${path}codes.${i}.code`)}>
      {code.code}
    </Part>
  ));
  const label = (
    <Part class="uc-http-l" {...shownAt(`${path}label`)}>
      {translate(http.label)}
    </Part>
  );
  return inline ? (
    <div class="uc-http-inline" {...opens}>
      {codes} {label}
    </div>
  ) : (
    <div class="uc-http" id="ucHttp" {...opens}>
      {codes}
      {label}
    </div>
  );
}
