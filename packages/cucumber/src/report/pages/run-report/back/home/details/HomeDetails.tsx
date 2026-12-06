import type { HomeDetailsView } from './home-details-view';
import type { QualityExplanation } from '../explanations/home-explanations-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';
import { Text } from '../../../../../ui/components/Text';
import { QualityByDomain, QualityDefinition } from '../explanations/HomeExplanations';

const FIGURES = ['scenarios', 'useCases', 'features', 'passed', 'executions'] as const;

/** What complements the gauges on demand: the volumes and the share of nominal cases, never a gauge again. */
export function HomeDetails({ details, quality }: { readonly details: HomeDetailsView; readonly quality: QualityExplanation | null }) {
  const { translateKey, translate } = usePageContext();
  const nominal = details.nominal;
  return (
    <>
      {FIGURES.map((name) => {
        const figure = details[name];
        return (
          figure && (
            <div class="hh-m">
              <span class="hh-m-n" {...shownAt(`details.${name}.value`)}>
                {figure.value}
              </span>
              <Text class="hh-m-l" said={figure.label} path={`details.${name}.label`} />
            </div>
          )
        );
      })}
      {nominal && (
        <div class="hh-m">
          <span class="hh-m-n">
            <span
              {...shownAt('details.nominal.nominalScenarios', 'details.nominal.totalScenarios')}
            >{`${nominal.nominalScenarios}/${nominal.totalScenarios}`}</span>
            <sup
              class="hh-m-info"
              tabIndex={0}
              title={nominal.hint.map(translate).join(' ')}
              aria-label={nominal.hint.map(translate).join(' ')}
              data-shown-title="details.nominal.hint"
            >
              i
            </sup>
          </span>
          <Text class="hh-m-l" said={nominal.label} path="details.nominal.label" />
        </div>
      )}
      {details.quality && (
        <div class="hh-more-quality">
          <div class="hh-m">
            <span class="hh-m-n" {...shownAt('details.quality.percent')}>{translate({ key: 'percent.shown', params: { percent: details.quality.percent } })}</span>
            <span class="hh-m-l">{translateKey('home.stat.quality')}</span>
          </div>
          <p class="hh-more-def">{quality && <QualityDefinition quality={quality} />}</p>
          {quality && <QualityByDomain quality={quality} />}
        </div>
      )}
    </>
  );
}
