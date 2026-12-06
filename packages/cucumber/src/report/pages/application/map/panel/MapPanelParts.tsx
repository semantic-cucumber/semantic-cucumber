import type { ComponentChild } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { ArrowListLine, ArrowScenarios, PayloadShown, ProofShown } from './call-panel-reading';
import type { ChainLinePiece, FlowLineMark, PanelMark } from './panel-reading';
import type { LinkShown } from './event-panel-reading';
import { shownAt } from '../../../../ui/text/shown';

/** What the reader does in the side panel, each gesture handed to the map. */
export interface PanelGestures {
  readonly openBox: () => void;
  readonly select: (id: string) => void;
  readonly filter: (text: string) => void;
  readonly othersToggled: (open: boolean) => void;
  readonly pickRoute: (at: number) => void;
  readonly follow: (id: string) => void;
  readonly lookAtHole: (index: number) => void;
  readonly showDifference: (difference: HTMLElement) => void;
}

/** Texts side by side written as one, as a page written as text holds them. */
export function joinedTexts(pieces: readonly ComponentChild[]): ComponentChild[] {
  return pieces.reduce<ComponentChild[]>((joined, piece) => {
    const last = joined[joined.length - 1];
    if (typeof piece === 'string' && typeof last === 'string') joined[joined.length - 1] = last + piece;
    else joined.push(piece);
    return joined;
  }, []);
}

/** A service's two letters on its own hue, where a panel names it. */
export function MarkOf({ mark, path }: { readonly mark: PanelMark; readonly path?: string }) {
  return (
    <span class="mark" style={`--hue:${mark.hue}`} aria-hidden="true" {...(path === undefined ? {} : shownAt(`${path}.letters`))}>
      {mark.letters}
    </span>
  );
}

/** A message as a side of the panel shows it: its title, the address it went to, its lines, or that there is none. */
export function Payload({ className, payload, path }: { readonly className: string; readonly payload: PayloadShown; readonly path: string }) {
  return (
    <div class={className}>
      <h4 {...shownAt(`${path}.label`)}>{payload.label}</h4>
      {payload.caption === null ? null : (
        <p class="amap-sample-of" {...shownAt(`${path}.caption`)}>
          {payload.caption}
        </p>
      )}
      {payload.lines === null ? (
        <span class="amap-none-payload" {...shownAt(`${path}.none`)}>
          {payload.none}
        </span>
      ) : (
        <pre {...shownAt(`${path}.lines`)}>
          {joinedTexts(
            payload.lines.flatMap((line, at) => [
              ...(at === 0 ? [] : ['\n']),
              line.path === undefined ? (
                line.text
              ) : (
                <span class="differs" data-path={line.path}>
                  {line.text}
                </span>
              ),
            ]),
          )}
        </pre>
      )}
    </div>
  );
}

/** How far a link is proven, and how. */
export function Proof({ proof, path }: { readonly proof: ProofShown; readonly path: string }) {
  return (
    <div class="amap-proof">
      <p class="amap-proof-level" {...shownAt(`${path}.label`)}>
        {`${proof.label} `}
        <b class={proof.level} {...shownAt(`${path}.reliability`)}>
          {proof.reliability}
        </b>
      </p>
      <p class="amap-proof-method" {...shownAt(`${path}.method`)}>
        {proof.method}
      </p>
      <p class="amap-proof-said" {...shownAt(`${path}.said`)}>
        {proof.said}
      </p>
      {proof.unattributed === undefined ? null : (
        <p class="amap-proof-said" {...shownAt(`${path}.unattributed`)}>
          {proof.unattributed}
        </p>
      )}
    </div>
  );
}

/** A line of a flow or of a cause, indented by its depth, lit or dimmed as the scenario shown takes it. */
export function FlowLine(props: {
  readonly text: string;
  readonly depth: number;
  readonly mark: FlowLineMark | { readonly lit: true };
  readonly path: string;
}) {
  const { mark } = props;
  const marks =
    mark === 'dim'
      ? { class: 'dim' }
      : 'lit' in mark
        ? mark.lit === true
          ? { class: 'lit' }
          : { class: 'lit', 'data-step': String(mark.lit) }
        : { 'data-step': String(mark.numbered) };
  return (
    <li {...marks} style={`padding-left:${props.depth * 1.2}rem`} {...shownAt(props.path)}>
      {props.text}
    </li>
  );
}

/** A link of a service, one click from its own panel: its event, where it reaches, how far it is proven. */
export function LinkButton({
  id,
  link,
  path,
  gestures,
}: {
  readonly id: string;
  readonly link: LinkShown;
  readonly path: string;
  readonly gestures: PanelGestures;
}) {
  const after = link.level !== null || link.note !== null ? ' ' : '';
  return (
    <button
      type="button"
      class="amap-service-link"
      data-element={id}
      data-nature={link.nature}
      {...shownAt(`${path}.reach`)}
      onClick={() => gestures.follow(id)}
    >
      {link.event === null ? null : <code {...shownAt(`${path}.event`)}>{link.event}</code>}
      {`${link.event === null ? '' : ' '}${link.reach}${after}`}
      {link.level !== null ? (
        <b class={link.level.level} {...shownAt(`${path}.level.reliability`)}>
          {link.level.reliability}
        </b>
      ) : link.note !== null ? (
        <i {...shownAt(`${path}.note`)}>{link.note}</i>
      ) : null}
    </button>
  );
}

function ChainLine({ line, path, unreceived }: { readonly line: readonly ChainLinePiece[]; readonly path: string; readonly unreceived: string | null }) {
  const texts = line.flatMap((piece, at) => ('mark' in piece ? [] : [`${path}.${at}.text`])).join(' ');
  const pieces: ComponentChild[] = line.map((piece, at) => ('mark' in piece ? <MarkOf mark={piece.mark} path={`${path}.${at}.mark`} /> : piece.text));
  const tail: ComponentChild[] = unreceived === null ? [] : [' → ', <i {...shownAt(`${path.replace(/\.line$/, '')}.unreceived`)}>{unreceived}</i>];
  return (
    <div class="amap-route" {...shownAt(texts)}>
      {joinedTexts([...pieces, ...tail])}
    </div>
  );
}

function ListLine({ line, path, gestures }: { readonly line: ArrowListLine; readonly path: string; readonly gestures: PanelGestures }) {
  if ('group' in line) {
    const group = line.group;
    if (group.http)
      return (
        <div class="amap-group">
          <code class="http" {...shownAt(`${path}.group.title`)}>
            {group.title}
          </code>
        </div>
      );
    return (
      <div class="amap-group">
        <code class={group.loose ? 'loose' : undefined} {...shownAt(`${path}.group.title`)}>
          {group.title}
        </code>
        <ChainLine line={group.line ?? []} path={`${path}.group.line`} unreceived={group.unreceived} />
      </div>
    );
  }
  const row = line.scenario;
  return (
    <button type="button" class={`amap-sc${row.on ? ' on' : ''}`} data-id={row.id} onClick={() => gestures.select(row.id)}>
      <MarkOf mark={row.mark} path={`${path}.scenario.mark`} />
      <span>
        <span class="amap-sc-t" {...shownAt(`${path}.scenario.title`)}>
          {row.title}
        </span>
        <span class="amap-sc-r" {...shownAt(`${path}.scenario.service`)}>
          {row.service}
        </span>
      </span>
      <span class={`amap-dot${row.dot ? ` ${row.dot}` : ''}`}></span>
    </button>
  );
}

/** The filter of a long list, holding as written the text it was drawn with, as the reader then types. */
function FilterInput({ placeholder, value, gestures }: { readonly placeholder: string; readonly value: string; readonly gestures: PanelGestures }) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    input.current!.setAttribute('value', value);
  }, []);
  return (
    <input
      class="amap-filter"
      type="search"
      placeholder={placeholder}
      ref={input}
      onInput={(event) => gestures.filter((event.currentTarget as HTMLInputElement).value)}
    />
  );
}

/** Under the title of an arrow: the scenario shown, the way to its Box, and the others that take the arrow. */
export function ScenarioWidget({ said, gestures }: { readonly said: ArrowScenarios; readonly gestures: PanelGestures }) {
  if (said.noCaller !== null)
    return (
      <div class="amap-scenario">
        <p class="amap-no-caller" {...shownAt('scenarios.noCaller')}>
          {said.noCaller}
        </p>
      </div>
    );
  if (said.shown === null) return null;
  const shown = said.shown;
  const others = said.others;
  const status = shown.status;
  return (
    <div class="amap-scenario">
      <div class="amap-shown">
        <MarkOf mark={shown.mark} path="scenarios.shown.mark" />
        <span class="amap-shown-text">
          <span class="amap-shown-label" {...shownAt('scenarios.shown.label')}>
            {shown.label}
          </span>{' '}
          <strong class="amap-shown-title" {...shownAt('scenarios.shown.title')}>
            {shown.title}
          </strong>
          <span class="amap-shown-where" {...shownAt(`scenarios.shown.service${status === null ? '' : ' scenarios.shown.status.text'}`)}>
            {status === null ? shown.service : status.failed ? `${shown.service} · ` : `${shown.service} · ${status.text}`}
            {status !== null && status.failed ? <b class="amap-failed">{status.text}</b> : null}
          </span>
        </span>
        <button type="button" class="amap-open" {...shownAt('scenarios.shown.open')} onClick={gestures.openBox}>
          {`→ ${shown.open}`}
        </button>
      </div>
      {others === null ? null : (
        <details class="amap-others" open={others.open} onToggle={(event) => gestures.othersToggled((event.currentTarget as HTMLDetailsElement).open)}>
          <summary {...shownAt('scenarios.others.summary')}>{others.summary}</summary>
          {others.filter === null ? null : <FilterInput placeholder={others.filter.placeholder} value={others.filter.value} gestures={gestures} />}
          <div class="amap-list">
            {others.list.map((line, at) => (
              <ListLine line={line} path={`scenarios.others.list.${at}`} gestures={gestures} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
