import { useContext } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import { GuidePartOf } from './GuideParts';
import { GuideLiveContext } from '../trouble/guide-live';
import type { GuideStepView } from '../ci-guide-view';

/** One step: why it is needed, what to do; done when the files tell it, ticked by the reader when only the forge knows. */
function GuideStep({ step, path }: { readonly step: GuideStepView; readonly path: string }) {
  const { translate, translateKey } = usePageContext();
  const live = useContext(GuideLiveContext);
  const done = live === null ? step.done : live.done(step);
  const flagged = live !== null && live.flagged.has(step.id);
  return (
    <li class={`guide-step${done ? ' done' : ''}${flagged ? ' flagged' : ''}`} id={`guide-${step.id}`} data-guide-step={step.id}>
      <h3 {...shownAt(`${path}.title`)}>{translate(step.title)}</h3>
      <p class="guide-why" {...shownAt(`${path}.why`)}>
        {translate(step.why)}
      </p>
      {step.parts.map((part, index) => (
        <GuidePartOf part={part} path={`${path}.parts.${index}`} />
      ))}
      {step.tickable ? (
        <label class="guide-tick">
          <input
            type="checkbox"
            data-guide-tick={step.id}
            checked={live !== null && live.ticked(step.id)}
            onChange={(event) => live?.tick(step.id, (event.currentTarget as HTMLInputElement).checked)}
          />
          {translateKey('hub.guide.tick')}
        </label>
      ) : null}
    </li>
  );
}

/** The guide's steps, in the order the pipeline runs them. */
export function GuideSteps({ view, path = 'steps' }: { readonly view: readonly GuideStepView[]; readonly path?: string }) {
  return (
    <ol class="guide">
      {view.map((step, index) => (
        <GuideStep step={step} path={`${path}.${index}`} />
      ))}
    </ol>
  );
}
