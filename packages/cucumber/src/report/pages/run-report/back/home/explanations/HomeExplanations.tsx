import type { GaugeExplanation, HomeExplanationsView, PlaneView, QualityExplanation } from './home-explanations-view';
import { CoveragePlane } from './CoveragePlane';
import { usePageContext } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';
import { Text } from '../../../../../ui/components/Text';
import { useHomeActions } from '../home-actions';
import { useDomainLabel } from '../../../../../ui/text/domain-label';

/** What a gauge measures, which the figure alone does not say: its definition, and for coverage the plane it reads on. */
export function HomeExplanation({
  kind,
  explanations,
  project,
}: {
  readonly kind: string;
  readonly explanations: HomeExplanationsView;
  readonly project: string;
}) {
  const { translate } = usePageContext();
  const page = useHomeActions();
  if (kind === 'cases')
    return <DefinitionWithPlane explanation={explanations.cases} emphasis="depth" path="explanations.cases" plane={explanations.plane} project={project} />;
  if (kind === 'routes')
    return <DefinitionWithPlane explanation={explanations.routes} emphasis="breadth" path="explanations.routes" plane={explanations.plane} project={project} />;
  if (kind === 'quality')
    return (
      explanations.quality && (
        <>
          <QualityDefinition quality={explanations.quality} />
          <QualityByDomain quality={explanations.quality} />
        </>
      )
    );
  const semantic = explanations.semantic;
  if (kind !== 'complete' || !semantic) return null;
  return (
    <>
      <Text said={semantic.definition} path="explanations.semantic.definition" markup />
      {semantic.toMigrate && (
        <>
          {' '}
          <button type="button" class="hh-exp-go" {...shownAt('explanations.semantic.toMigrate')} onClick={() => page.openIncomplete?.()}>
            {translate(semantic.toMigrate)}
          </button>
        </>
      )}
    </>
  );
}

function DefinitionWithPlane(props: {
  explanation: GaugeExplanation | null;
  emphasis: 'depth' | 'breadth';
  path: string;
  plane: PlaneView | null;
  project: string;
}) {
  const { explanation, emphasis, path, plane, project } = props;
  const { translate } = usePageContext();
  if (!explanation) return null;
  const definition = <span {...shownAt(`${path}.definition`)} dangerouslySetInnerHTML={{ __html: explanation.definition.map(translate).join('') }} />;
  if (!plane) return <div class="hh-exp-text">{definition}</div>;
  return (
    <>
      <div class="hh-exp-text">
        {definition}
        {explanation.reading && <Text tag="p" class="hh-exp-read" said={explanation.reading} path={`${path}.reading`} />}
      </div>
      <CoveragePlane plane={plane} emphasis={emphasis} project={project} />
    </>
  );
}

/** A definition of the catalog carries its own markup. */
export function QualityDefinition({ quality }: { readonly quality: QualityExplanation }) {
  const { translate } = usePageContext();
  return <span {...shownAt('explanations.quality.definition')} dangerouslySetInnerHTML={{ __html: quality.definition.map(translate).join('') }} />;
}

export function QualityByDomain({ quality }: { readonly quality: QualityExplanation }) {
  const domainLabel = useDomainLabel();
  const { translate } = usePageContext();
  if (quality.byDomain.length === 0) return null;
  return (
    <div class="hh-qdoms">
      {quality.byDomain.map((domain, at) => (
        <div class="hh-qdom">
          <span class="hh-qdom-n" {...shownAt(`explanations.quality.byDomain.${at}.domain`)}>
            {domainLabel(domain.domain)}
          </span>
          <span class="hh-qdom-track">
            <span class={`hh-qdom-fill t-${domain.tier}`} style={`width:${domain.percent}%`}></span>
          </span>
          <span class="hh-qdom-p" {...shownAt(`explanations.quality.byDomain.${at}.percent`)}>{translate({ key: 'percent.shown', params: { percent: domain.percent } })}</span>
        </div>
      ))}
    </div>
  );
}
