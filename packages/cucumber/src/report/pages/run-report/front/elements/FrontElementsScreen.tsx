import { Fragment, type RefObject } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { isFrontCorpus } from '../../../../../model/judgements/project/front-facet';
import {
  declaredViewOf,
  undeclaredViewOf,
  type DeclaredCardScreen,
  type ElementFamily,
  type UndeclaredCardScreen,
  type UndeclaredReading,
} from './front-elements-view';
import type { CatalogText } from '../../../../../support/view-text';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { useAddress } from '../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { frontCapturesOf, type ElementShot, type FrontCaptures } from '../captures';
import { useFrontOpeners, useTabShown } from '../front-openers';
import { ELEMENT_FAMILIES, frontElementsOf, type ElementChoice, type FrontElements } from './front-elements-input';

type Viewed = HTMLElement & { shownView?: unknown };

/**
 * The Elements of a front: one family at a time, searched as the reader types, the stacks of undeclared labels
 * unfolded on a click. Drawn the first time its tab opens, as the page drew it: each card's shot is a page rebuilt.
 */
export function FrontElementsScreen({ view: model }: { readonly view: ReportModel }) {
  if (isFrontCorpus((model.pages ?? []) as never)) return <ElementCatalog model={model} />;
  return <ElementsFrame elements={null} drawing={0} gestures={null} />;
}

/** What the catalog holds between two drawings: whether it is drawn yet, the reader's choice, each drawing counted. */
interface CatalogState {
  readonly built: boolean;
  readonly choice: ElementChoice;
  readonly drawing: number;
}

/** What the reader does on the catalog. */
interface CatalogGestures {
  readonly onType: (text: string) => void;
  readonly onFamily: (family: ElementFamily) => void;
  readonly onDeclared: (index: number) => void;
  readonly onUndeclared: (index: number) => void;
}

function ElementCatalog({ model }: { readonly model: ReportModel }) {
  const { translateKey, translate } = usePageContext();
  const openers = useFrontOpeners();
  const captures = useMemo(() => frontCapturesOf(model, { translate, translateKey: translateKey }), [model, translate, translateKey]);
  const [state, setState] = useState<CatalogState>({ built: false, choice: { family: 'read', text: '', expanded: new Set() }, drawing: 0 });
  const { built, choice, drawing } = state;
  const head = useRef<HTMLDivElement>(null);
  const families = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // Each drawing replaces what the page drew before, as its markup did: the shots and the outlines are drawn again on it.
  const drawWith = (change: (choice: ElementChoice) => ElementChoice) =>
    setState((before) => ({ built: true, choice: change(before.choice), drawing: before.drawing + 1 }));
  const elements = useMemo(() => (built ? frontElementsOf(model, choice, translateKey, captures.shown) : null), [model, built, choice, translateKey]);

  const record = useAddress(
    () => (choice.family !== 'read' && body.current?.parentElement?.classList.contains('active') ? { family: choice.family } : {}),
    (address) => {
      const family = ELEMENT_FAMILIES.includes(address['family'] as ElementFamily) ? (address['family'] as ElementFamily) : 'read';
      if (family !== choice.family) setState((before) => ({ ...before, choice: { ...before.choice, family }, drawing: before.drawing + 1 }));
    },
  );
  useTabShown('p-front-el', () => {
    if (!built) drawWith((chosen) => chosen);
  });

  useLayoutEffect(() => {
    if (elements === null || body.current === null) return;
    for (const told of [head.current, count.current, families.current, body.current]) if (told) (told as Viewed).shownView = elements.screen;
    mountShotsInView(body.current, elements, captures);
    captures.drawEnvelopes(body.current, (slot) =>
      drawWith((chosen) => ({ ...chosen, expanded: new Set([...chosen.expanded].filter((id) => id !== `stack:${slot}`)) })),
    );
  }, [drawing]);

  const gestures: CatalogGestures = {
    onType: (text) => drawWith((chosen) => ({ ...chosen, text })),
    onFamily: (family) => {
      drawWith((chosen) => ({ ...chosen, family }));
      record(true);
    },
    onDeclared: (index) => {
      const item = elements!.found[index]!;
      const siblings = elements!.found.filter((other) => other.type === item.type);
      openers.openElement(siblings.map(declaredViewOf), siblings.indexOf(item), { scope: { key: 'front.element.scopeSameType' }, toPage: true });
    },
    onUndeclared: (index) => {
      const card = elements!.stacked[index]!;
      if (card.members) {
        drawWith((chosen) => ({ ...chosen, expanded: new Set([...chosen.expanded, card.id]) }));
        return;
      }
      const views = elements!.stacked.filter((other) => !other.members);
      openers.openElement(
        views.map((view) => undeclaredViewOf(view as unknown as UndeclaredReading)),
        views.indexOf(card),
        {
          scope: { key: 'front.element.scopeUndeclared' },
          toPage: true,
        },
      );
    },
  };
  return <ElementsFrame elements={elements} drawing={drawing} gestures={gestures} refs={{ head, families, count, body }} />;
}

/** Each shot is a full page rebuilt offline: built when it scrolls into view only. */
function mountShotsInView(body: HTMLElement, elements: FrontElements, captures: FrontCaptures): void {
  const lazy = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        lazy.unobserve(entry.target);
        const holder = entry.target as HTMLElement;
        if (holder.dataset['ushot'] !== undefined) {
          captures.mountElement(holder, elements.stacked[Number(holder.dataset['ushot'])]!.shot as ElementShot, undefined);
          return;
        }
        const item = elements.found[Number(holder.dataset['shot'])]!;
        captures.mountElement(holder, item.shot as ElementShot, item.css);
      }),
    { rootMargin: '200px' },
  );
  body.querySelectorAll('.fe-shot[data-shot], .fe-shot[data-ushot]').forEach((holder) => lazy.observe(holder));
}

interface FrameRefs {
  readonly head: RefObject<HTMLDivElement | null>;
  readonly families: RefObject<HTMLDivElement | null>;
  readonly count: RefObject<HTMLSpanElement | null>;
  readonly body: RefObject<HTMLDivElement | null>;
}

/** The tab as the page laid it out: its head, its families and its search, its body; empty until it is first drawn. */
function ElementsFrame({
  elements,
  drawing,
  gestures,
  refs,
}: {
  readonly elements: FrontElements | null;
  readonly drawing: number;
  readonly gestures: CatalogGestures | null;
  readonly refs?: FrameRefs;
}) {
  const { translate, translateKey } = usePageContext();
  const screen = elements?.screen ?? null;
  return (
    <>
      <div id="feHead" ref={refs?.head}>
        {screen && (
          <Fragment key={drawing}>
            <div class="view-head">
              <div>
                <h2 class="view-title" {...shownAt('title')}>
                  {translate(screen.title)}
                </h2>
                <p class="view-lede" {...shownAt('lede')}>
                  {translate(screen.lede)}
                </p>
              </div>
            </div>
          </Fragment>
        )}
      </div>
      <div class="view-filter fe-search">
        <div class="actor-seg fe-families" id="feFamilies" ref={refs?.families}>
          {screen && (
            <Fragment key={drawing}>
              {screen.families.map((family, at) => (
                <button
                  type="button"
                  data-family={family.name}
                  {...(family.on ? { class: 'on' } : {})}
                  {...shownAt(`families.${at}.label`)}
                  onClick={() => gestures?.onFamily(family.name)}
                >
                  {translate(family.label)}
                  <span class="n" {...shownAt(`families.${at}.count`)}>
                    {family.count}
                  </span>
                </button>
              ))}
            </Fragment>
          )}
        </div>
        <input
          type="text"
          id="feText"
          data-i18n-placeholder="front.search.elements"
          data-i18n-aria-label="explore.facet.freeText"
          aria-label={translateKey('explore.facet.freeText')}
          placeholder={translateKey('front.search.elements')}
          onInput={(event) => gestures?.onType((event.currentTarget as HTMLInputElement).value)}
          onKeyDown={(event) => {
            const input = event.currentTarget as HTMLInputElement;
            if (event.key === 'Escape' && input.value) {
              input.value = '';
              gestures?.onType('');
            }
          }}
        />
        <span id="feTextCount" ref={refs?.count} {...(screen ? shownAt('searchCount') : {})}>
          {screen?.searchCount ? translate(screen.searchCount) : ''}
        </span>
      </div>
      <div id="feBody" ref={refs?.body}>
        {elements && gestures && (
          <Fragment key={drawing}>
            <ElementsBody elements={elements} gestures={gestures} />
          </Fragment>
        )}
      </div>
    </>
  );
}

function ElementsBody({ elements, gestures }: { readonly elements: FrontElements; readonly gestures: CatalogGestures }) {
  const { translate } = usePageContext();
  const body = elements.screen.body;
  if (body.kind === 'empty')
    return (
      <div class="fs-empty" {...shownAt('body.text')}>
        {translate(body.text)}
      </div>
    );
  if (body.kind === 'undeclared')
    return (
      <div class="fe-family">
        <p class="fp-section-sub" {...shownAt('body.sub')}>
          {translate(body.sub)}
        </p>
        <div class="fe-grid">
          {body.runs.map((run, r) =>
            run.cards.map((card, at) => (
              <UndeclaredCard
                card={card}
                path={`body.runs.${r}.cards.${at}`}
                band={run.band ? { slot: run.band.slot, label: at === 0 ? translate(run.band.label) : null } : null}
                onClick={() => gestures.onUndeclared(card.index)}
              />
            )),
          )}
        </div>
      </div>
    );
  return (
    <div class="fe-family">
      <p class="fp-section-sub" {...shownAt('body.sub')}>
        {translate(body.sub)}
      </p>
      {body.groups.map((group, g) => (
        <section class={`fp-section fe-type-${group.type}`}>
          <h3 class="fe-type-h" {...shownAt(`body.groups.${g}.icon body.groups.${g}.label`)}>
            {`${group.icon} ${translate(group.label)}`}
            <span class="n" {...shownAt(`body.groups.${g}.count`)}>
              {group.count}
            </span>
          </h3>
          <div class="fe-grid">
            {group.cards.map((card, at) => (
              <DeclaredCard card={card} path={`body.groups.${g}.cards.${at}`} onClick={() => gestures.onDeclared(card.index)} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ElementShot({ noImage, holder, path }: { readonly noImage: CatalogText | null; readonly holder: Record<string, string>; readonly path: string }) {
  const { translate } = usePageContext();
  if (noImage)
    return (
      <div class="fe-shot none" {...shownAt(path)}>
        {translate(noImage)}
      </div>
    );
  return <div class="fe-shot" {...holder}></div>;
}

function DeclaredCard({ card, path, onClick }: { readonly card: DeclaredCardScreen; readonly path: string; readonly onClick: () => void }) {
  const { translate } = usePageContext();
  return (
    <article class={`fe-card${card.layout ? ' layout' : ''}`} data-i={card.index} onClick={onClick}>
      <ElementShot noImage={card.noImage} holder={{ 'data-shot': String(card.index) }} path={`${path}.noImage`} />
      <div class="fe-body">
        <div class="fe-name" {...shownAt(`${path}.name`)}>
          {card.name}
        </div>
        <div class="fe-where" {...shownAt(`${path}.place ${path}.key`)}>
          {`${translate(card.place)} · `}
          <code>{card.key}</code>
        </div>
        <div class={`fe-use${card.used ? '' : ' none'}`} {...shownAt(`${path}.use`)}>
          {translate(card.use)}
        </div>
      </div>
    </article>
  );
}

/** An undeclared card; one of an unfolded stack carries its slot, the first also its label, for the outline drawn around them. */
function UndeclaredCard({
  card,
  path,
  band,
  onClick,
}: {
  readonly card: UndeclaredCardScreen;
  readonly path: string;
  readonly band: { readonly slot: string; readonly label: string | null } | null;
  readonly onClick: () => void;
}) {
  const { translate } = usePageContext();
  return (
    <article
      {...(band ? { 'data-band': band.slot } : {})}
      {...(band?.label != null ? { 'data-band-label': band.label } : {})}
      class={`fe-card${card.layout ? ' layout' : ''}${card.stacked ? ' fp-stack' : ''}`}
      data-u={card.index}
      onClick={onClick}
    >
      <ElementShot noImage={card.noImage} holder={{ 'data-ushot': String(card.index) }} path={`${path}.noImage`} />
      <div class="fe-body">
        <div class="fe-name" {...shownAt(`${path}.name`)}>
          {card.name}
        </div>
        <div class="fe-where" {...shownAt(`${path}.place`)}>
          {translate(card.place)}
        </div>
        <div class={`fe-use${card.touched ? '' : ' none'}`} {...shownAt(`${path}.use`)}>
          {translate(card.use)}
        </div>
      </div>
    </article>
  );
}
