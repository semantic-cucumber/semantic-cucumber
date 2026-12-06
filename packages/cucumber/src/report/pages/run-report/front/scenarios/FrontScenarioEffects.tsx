import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import type { PayloadEffect } from '../../back/explorer/screens/scenario/payload/payload-view';
import type { FrontEffectsGroup, FrontScenarioEffectsScreen } from './front-scenario-effects';

type OnPayloads = (payloads: readonly PayloadEffect[]) => void;

/** The holes in plain sight; the effects no gesture in particular owns folded under their count. */
export function FrontScenarioEffects({ effects, onPayloads }: { readonly effects: FrontScenarioEffectsScreen; readonly onPayloads: OnPayloads }) {
  const { translate } = usePageContext();
  return (
    <>
      {effects.unchecked && (
        <div class="fs-unchecked">
          <span class="fs-effects-l" {...shownAt('effects.unchecked.label')}>
            {translate(effects.unchecked.label)}
          </span>
          <EffectLines group={effects.unchecked} path="effects.unchecked" onPayloads={onPayloads} />
        </div>
      )}
      {effects.observed && (
        <div class="fs-observed">
          <span class="fs-effects-l" {...shownAt('effects.observed.label')}>
            {translate(effects.observed.label)}
          </span>
          <EffectLines group={effects.observed} path="effects.observed" onPayloads={onPayloads} />
        </div>
      )}
      {effects.others && (
        <details class="fs-others">
          <summary {...shownAt('effects.others.label')}>{translate(effects.others.label)}</summary>
          <EffectLines group={effects.others} path="effects.others" onPayloads={onPayloads} />
        </details>
      )}
    </>
  );
}

function EffectLines({ group, path, onPayloads }: { readonly group: FrontEffectsGroup; readonly path: string; readonly onPayloads: OnPayloads }) {
  const { translate } = usePageContext();
  return (
    <ul class="fs-effects">
      {group.lines.map((line, at) => (
        <li>
          <a
            href="#"
            onClick={(clicked) => {
              clicked.preventDefault();
              onPayloads(line.payloads);
            }}
          >
            <code {...shownAt(`${path}.lines.${at}.system`)}>{line.system}</code> <span {...shownAt(`${path}.lines.${at}.change`)}>{translate(line.change)}</span>
          </a>
          {line.advice && (
            <p class="fs-effect-advice" {...shownAt(`${path}.lines.${at}.advice`)}>
              {translate(line.advice)}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
