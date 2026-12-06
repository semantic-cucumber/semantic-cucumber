import type { ComponentChildren } from 'preact';
import type { PlaneView } from './home-explanations-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';
import { Text } from '../../../../../ui/components/Text';
import { coveragePlaneSvg } from './coverage-plane';
import { PlaneMarks } from './PlaneMarks';
import { useDomainLabel } from '../../../../../ui/text/domain-label';

const OUTSIDE_KEYS = { withoutUseCase: 'home.plane.withoutUseCase', withoutRoute: 'home.plane.withoutRoute', withNeither: 'home.plane.withNeither' } as const;

/** The coverage plane, as the library draws it; its caption names what the plane leaves out. */
export function CoveragePlane({ plane, emphasis, project }: { readonly plane: PlaneView; readonly emphasis: 'depth' | 'breadth'; readonly project: string }) {
  const { translateKey } = usePageContext();
  const domainLabel = useDomainLabel();
  const words = {
    breadthAxis: translateKey('home.plane.breadthAxis'),
    depthAxis: translateKey('home.plane.depthAxis'),
    breadthEnd: translateKey('home.plane.breadthEnd'),
    depthEnd: translateKey('home.plane.depthEnd'),
    deepNarrow: translateKey('home.plane.deepNarrow'),
    wideDeep: translateKey('home.plane.wideDeep'),
    nothingYet: translateKey('home.plane.nothingYet'),
    wideShallow: translateKey('home.plane.wideShallow'),
    pointTitle: (name: string, breadth: number, depth: number) => translateKey('home.plane.point', { name, breadth, depth }),
    percent: (value: number) => translateKey('percent.shown', { percent: value }),
  };
  const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!);
  // A wording that names domains carries their markup: the domains are escaped, the wording kept.
  const outside = plane.outside.map(({ reason, domains }, at) => (
    <span
      {...shownAt(`explanations.plane.outside.${at}.domains`)}
      dangerouslySetInnerHTML={{
        __html: translateKey(OUTSIDE_KEYS[reason], {
          domains: domains.map((domain) => `<b>${escapeHtml(domainLabel(domain))}</b>`).join(', '),
          count: domains.length,
        }),
      }}
    />
  ));
  const caption: ComponentChildren[] = [];
  if (outside.length > 0)
    caption.push(
      <p>
        {translateKey('home.plane.outside')}
        {outside.map((line, at) => (
          <>
            {at > 0 && ' '}
            {line}
          </>
        ))}
      </p>,
    );
  if (plane.routesOutsideDomains)
    caption.push(
      <p>
        <Text said={plane.routesOutsideDomains} path="explanations.plane.routesOutsideDomains" />
      </p>,
    );
  return (
    <figure class="hh-plane">
      <PlaneMarks plane={plane} svg={coveragePlaneSvg(plane, emphasis, words, project || translateKey('home.plane.project'), domainLabel)} project={project} />
      {caption.length > 0 && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
