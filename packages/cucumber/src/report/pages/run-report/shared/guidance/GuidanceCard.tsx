import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { CatalogText } from '../../../../../support/view-text';
import { shownAt } from '../../../../ui/text/shown';
import { Text } from '../../../../ui/components/Text';
import { GUIDANCE_CLOSED_EVENT, useOpenGuidance } from './open-guidance';

/** The card whose sheet is open, and how to open another: none once the sheet closes. */
export function useOpenedCard(): { readonly opened: string | null; readonly open: (card: string) => void } {
  const [opened, mark] = useState<string | null>(null);
  const openGuidance = useOpenGuidance();
  useEffect(() => {
    const unmark = () => mark(null);
    document.addEventListener(GUIDANCE_CLOSED_EVENT, unmark);
    return () => document.removeEventListener(GUIDANCE_CLOSED_EVENT, unmark);
  }, []);
  return {
    opened,
    open: (card) => {
      mark(card);
      openGuidance(card);
    },
  };
}

/** A card of the home: what to do, how many and of what, in one sentence; clicked, it opens its sheet. */
export function GuidanceCard(props: {
  readonly title: CatalogText;
  readonly count: number;
  readonly unit: CatalogText;
  readonly sentence: CatalogText;
  readonly defect: boolean;
  readonly active: boolean;
  readonly path: string;
  /** The fields of the view the title and the count are read from: the front's check and the back's way forward name them apart. */
  readonly fields: { readonly title: string; readonly count: string };
  readonly onOpen: () => void;
  readonly children?: ComponentChildren;
}) {
  const { path } = props;
  return (
    <button
      type="button"
      class={`home-cta-card${props.defect ? ' defect' : ''}${props.active ? ' active' : ''}`}
      aria-haspopup="dialog"
      onClick={props.onOpen}
    >
      <Text tag="div" class="home-cta-verb" said={props.title} path={`${path}.${props.fields.title}`} />
      <div class="home-cta-n">
        <span {...shownAt(`${path}.${props.fields.count}`)}>{props.count}</span> <Text class="home-cta-unit" said={props.unit} path={`${path}.unit`} />
      </div>
      <Text tag="div" class="home-cta-u" said={props.sentence} path={`${path}.sentence`} />
      {props.children}
      <span class="home-cta-open" aria-hidden="true">
        →
      </span>
    </button>
  );
}
