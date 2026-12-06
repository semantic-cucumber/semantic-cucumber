import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { PlaneView } from './home-explanations-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';
import { useDomainLabel } from '../../../../../ui/text/domain-label';

/** A point of the plane is chosen by its domain; the project's mark by none. */
type Chosen = { readonly domain: string | null } | null;

/**
 * The plane's marks, drawn by the library as SVG: a mark clicked, or pressed with Enter or Space, says its routes and
 * its cases under the plane and leads to them; clicked again, it folds. The marks are the library's drawing, not
 * components: the one chosen is marked on it once drawn.
 */
export function PlaneMarks({ plane, svg, project }: { readonly plane: PlaneView; readonly svg: string; readonly project: string }) {
  const [chosen, choose] = useState<Chosen>(null);
  const drawing = useRef<HTMLDivElement>(null);
  // Marked as the render commits, in the click itself: read right after, it is on.
  useLayoutEffect(() => {
    drawing.current?.querySelectorAll('.plane-mark').forEach((group) => {
      const mark = group.querySelector('.plane-point, .plane-project');
      const on =
        chosen !== null &&
        mark !== null &&
        (chosen.domain === null ? mark.classList.contains('plane-project') : mark.getAttribute('data-domain') === chosen.domain);
      group.classList.toggle('plane-mark-on', on);
    });
  }, [chosen]);
  const toggle = (target: EventTarget | null) => {
    const mark = (target as Element | null)?.closest?.('.plane-point, .plane-project');
    if (!mark) return false;
    const domain = mark.getAttribute('data-domain');
    choose(chosen !== null && chosen.domain === domain ? null : { domain });
    return true;
  };
  return (
    <>
      <div
        ref={drawing}
        {...shownAt('explanations.plane.points')}
        dangerouslySetInnerHTML={{ __html: svg }}
        onClick={(event) => toggle(event.target)}
        onKeyDown={(event) => {
          if ((event.key === 'Enter' || event.key === ' ') && (event.target as Element).closest('.plane-point, .plane-project')) {
            event.preventDefault();
            toggle(event.target);
          }
        }}
      />
      <div class="plane-detail" hidden={chosen === null}>
        {chosen !== null && <PlaneDetail plane={plane} domain={chosen.domain} project={project} />}
      </div>
    </>
  );
}

/** What a mark stands for: its routes and its cases, and the way to the cases it misses, or to all of them by domain. */
function PlaneDetail({ plane, domain, project }: { readonly plane: PlaneView; readonly domain: string | null; readonly project: string }) {
  const { translateKey, translate } = usePageContext();
  const domainLabel = useDomainLabel();
  const index = domain === null ? -1 : plane.points.findIndex((point) => point.domain === domain);
  const point = index < 0 ? null : plane.points[index]!;
  const path = point ? `explanations.plane.points.${index}` : 'explanations.plane.project';
  const detail = point ? point.detail : plane.project.detail;
  const goal = point ? point.domain : null;
  const nameShown = goal !== null ? shownAt(`${path}.domain`) : project ? shownAt('header.title.project') : {};
  return (
    <>
      <b {...nameShown}>{point ? domainLabel(point.domain) : project || translateKey('home.plane.project')}</b>
      {' · '}
      <span {...shownAt(`${path}.detail.routes`)}>{translate(detail.routes)}</span>
      {' · '}
      <span {...shownAt(`${path}.detail.cases`)}>{translate(detail.cases)}</span>{' '}
      <button type="button" class="plane-detail-go" data-domain={goal ?? undefined} onClick={() => openDomainCases(goal)}>
        {translateKey(goal === null ? 'home.plane.casesByDomain' : 'home.plane.missingCases')}
      </button>
    </>
  );
}

// The domain's row lives in another part of the home: reached through the page, as a reader would, by opening it.
function openDomainCases(domain: string | null): void {
  const row = Array.from(document.querySelectorAll<HTMLElement>('#homeDomains .home-dom')).find(
    (candidate) => domain === null || decodeURIComponent(candidate.dataset.domain ?? '') === domain,
  );
  const target = domain === null ? document.getElementById('homeBetterSec') : row;
  if (!target) return;
  if (domain !== null && row && !row.classList.contains('open')) row.click();
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
