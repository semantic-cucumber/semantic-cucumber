import { useContext, useRef } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import { TroubleLiveContext, type Diagnosis } from './guide-live';
import type { GuideTroubleView } from '../ci-guide-view';

/** What the guide says of a log: an error, nothing known, or each cause with the step to do again. */
function DiagnosisSaid({ diagnosis }: { readonly diagnosis: Diagnosis }) {
  const { translateKey } = usePageContext();
  if (diagnosis.kind === 'refused') return <p class="hub-check ko">{diagnosis.said}</p>;
  if (diagnosis.kind === 'unknown') return <p class="hub-check">{diagnosis.said}</p>;
  return (
    <ul class="guide-causes">
      {diagnosis.causes.map((cause) => (
        <li>
          <p>{cause.said}</p>
          {cause.step === undefined ? null : (
            <a class="btn" href={`#guide-${cause.step}`}>
              {translateKey('hub.guide.trouble.again', { number: cause.number })}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * After the last step, not one of them: what to do when the pipeline fails. The trigger job has no log, its error
 * only in a tooltip that cannot be selected: its messages are offered to click; another job's log is pasted.
 */
export function GuideTrouble({ view, path = 'trouble' }: { readonly view: GuideTroubleView; readonly path?: string }) {
  const { translateKey } = usePageContext();
  const live = useContext(TroubleLiveContext);
  const log = useRef<HTMLTextAreaElement>(null);
  const jobs = view.groups.flatMap((group) => group.jobs);
  const busy = (key: string) => (live !== null && live.busy === key ? { disabled: true } : { disabled: false });
  const busyClass = (base: string, key: string) => `${base}${live !== null && live.busy === key ? ' busy' : ''}`;
  return (
    <section class="guide-trouble" id="guideTrouble">
      <h3>{translateKey('hub.guide.trouble.title')}</h3>
      <p>{translateKey('hub.guide.trouble.which')}</p>
      <div class="guide-trouble-jobs">
        {view.groups.map((group, at) => (
          <div class="guide-trouble-group">
            <span {...shownAt(`${path}.groups.${at}.repository`)}>{group.repository}</span>
            <div>
              {group.jobs.map((job, index) => (
                <button
                  class={live !== null && live.chosen === jobs.indexOf(job) ? 'btn primary' : 'btn'}
                  type="button"
                  data-trouble-job={job.way}
                  {...shownAt(`${path}.groups.${at}.jobs.${index}.name`)}
                  onClick={() => live?.choose(jobs.indexOf(job), job.way)}
                >
                  {job.name}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div class="guide-trouble-way" id="troubleTrigger" hidden={live === null || live.way !== 'trigger'}>
        <p>{translateKey('hub.guide.trouble.triggerSay')}</p>
        <div class="guide-failures">
          {view.messages.map((message, index) => (
            <button
              class={busyClass('gl-failure', message)}
              type="button"
              data-trouble-message={message}
              {...shownAt(`${path}.messages.${index}`)}
              {...busy(message)}
              onClick={() => live?.diagnose(message, message)}
            >
              <span aria-hidden="true">✕</span>
              {message}
            </button>
          ))}
        </div>
      </div>
      <div class="guide-trouble-way" id="troubleOther" hidden={live === null || live.way !== 'other'}>
        <p>{translateKey('hub.guide.trouble.say')}</p>
        <textarea id="guideLog" rows={6} spellcheck={false} placeholder={translateKey('hub.guide.trouble.placeholder')} ref={log}></textarea>
        <button
          class={busyClass('btn primary', 'log')}
          type="button"
          id="guideDiagnose"
          {...busy('log')}
          onClick={() => {
            const pasted = log.current!.value;
            if (!pasted.trim()) log.current!.focus();
            else live?.diagnose(pasted, 'log');
          }}
        >
          {translateKey('hub.guide.trouble.diagnose')}
        </button>
      </div>
      <div id="guideDiagnosis" role="status">
        {live === null || live.diagnosis === null ? null : <DiagnosisSaid diagnosis={live.diagnosis} />}
      </div>
    </section>
  );
}
