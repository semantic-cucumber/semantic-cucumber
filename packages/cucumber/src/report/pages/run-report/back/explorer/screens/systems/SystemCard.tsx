import { usePageContext } from '../../../../../../shell/start/page-context';
import type { SystemsScreen } from './system-view';
import { shownAt } from '../../../../../../ui/text/shown';

type CardShown = SystemsScreen['groups'][number]['cards'][number];
type Figure = CardShown['figures'][number];

const FAILURE_CLASSES: Readonly<Record<CardShown['badges'][number]['kind'], string>> = {
  met: 'badge--met system-card__badge--failure-met',
  missed: 'badge--warning system-card__badge--failure-missed',
  unverified: 'system-card__badge--failure-unverified',
  never: 'system-card__badge--failure-never',
  neverObserved: 'badge--warning system-card__badge--never-observed',
};

/** A system as a card: its nature, how many scenarios touch, prepare, verify and put it down, its marks; opened on a click or a key. */
export function SystemCard({ card, path, onOpen }: { readonly card: CardShown; readonly path: string; readonly onOpen: (name: string) => void }) {
  const { translate } = usePageContext();
  const pressed = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onOpen(card.name);
  };
  return (
    <div class="catalog-card system-card" data-system={encodeURIComponent(card.name)} role="button" tabIndex={0} onClick={() => onOpen(card.name)} onKeyDown={pressed}>
      <div>
        <h4 class="catalog-card__name" {...shownAt(`${path}.name`)}>
          <span class="system-card__icon">
            <SystemIcon family={card.family} />
          </span>
          {card.name}
        </h4>
        <div class="catalog-card__subtitle" {...shownAt(`${path}.nature`)}>
          {translate(card.nature)}
        </div>
      </div>
      <div class="system-card__stats">
        <SystemFigures figures={card.figures} path={`${path}.figures`} />
      </div>
      <div class="badges">
        {card.badges.map((badge, index) => (
          <span class={`badge ${FAILURE_CLASSES[badge.kind]}`} {...shownAt(`${path}.badges.${index}.text`)}>
            {translate(badge.text)}
          </span>
        ))}
      </div>
    </div>
  );
}

function SystemFigures({ figures, path }: { readonly figures: readonly Figure[]; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <>
      {figures.map((figure, index) => (
        <div class={`system-card__stat${figure.zero ? ' system-card__stat--zero' : ''}`}>
          <b {...shownAt(`${path}.${index}.value`)}>{figure.value}</b>
          <span {...shownAt(`${path}.${index}.label`)}>{translate(figure.label)}</span>
        </div>
      ))}
    </>
  );
}

/** The icon of a system's family; a family without its own icon shows a server. */
function SystemIcon({ family }: { readonly family: string }) {
  switch (family) {
    case 'database':
      return (
        <svg viewBox="0 0 16 16">
          <ellipse cx="8" cy="4" rx="5" ry="2" />
          <path d="M3 4v8c0 1.1 2.2 2 5 2s5-.9 5-2V4" />
          <path d="M3 8c0 1.1 2.2 2 5 2s5-.9 5-2" />
        </svg>
      );
    case 'cache':
      return (
        <svg viewBox="0 0 16 16">
          <circle cx="5.5" cy="8" r="2.5" />
          <path d="M8 8h6M12 8v2.5M14 8v1.5" />
        </svg>
      );
    case 'partner':
      return (
        <svg viewBox="0 0 16 16">
          <path d="M6 2v3M10 2v3M5 5h6v3a3 3 0 0 1-6 0z" />
          <path d="M8 11v3" />
        </svg>
      );
    case 'event':
      return (
        <svg viewBox="0 0 16 16">
          <path d="M2 5h9M9 3l2 2-2 2M14 11H5M7 9l-2 2 2 2" />
        </svg>
      );
    case 'mail':
      return (
        <svg viewBox="0 0 16 16">
          <rect x="2.5" y="4" width="11" height="8" rx="1" />
          <path d="M3 5l5 3.5L13 5" />
        </svg>
      );
    case 'push':
      return (
        <svg viewBox="0 0 16 16">
          <path d="M8 2.5a3.5 3.5 0 0 0-3.5 3.5c0 3-1.5 4-1.5 4h10s-1.5-1-1.5-4A3.5 3.5 0 0 0 8 2.5z" />
          <path d="M6.7 12.5a1.4 1.4 0 0 0 2.6 0" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 16 16">
          <rect x="2.5" y="2.5" width="11" height="4.2" rx="1" />
          <rect x="2.5" y="9.3" width="11" height="4.2" rx="1" />
        </svg>
      );
  }
}
