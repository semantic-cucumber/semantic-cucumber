import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { PayloadView, SystemLabel } from './payload-view';
import { PayloadSamples } from './PayloadSamples';
import { ENLARGE_CAPTURE_COMMAND } from './CaptureLightbox';

type EffectShown = PayloadView['effects'][number];

/** Each effect of a payload: its system, what changed, its description, where its example comes from, its capture, its samples. */
export function PayloadEffects({ view }: { readonly view: PayloadView }) {
  return (
    <>
      {view.effects.map((effect, index) => (
        <PayloadEffectEntry effect={effect} path={`effects.${index}`} />
      ))}
    </>
  );
}

function PayloadEffectEntry({ effect, path }: { readonly effect: EffectShown; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <div class="uc-pl-i">
      <div>
        <span class="uc-silent-sys" data-shown={`${path}.system.trunk ${path}.system.leaf`}>
          <SystemLabelText label={effect.system} />
        </span>{' '}
        <span class="uc-silent-sum" {...shownAt(`${path}.change`)}>
          {translate(effect.change)}
        </span>
      </div>
      {effect.description !== undefined && (
        <div class="uc-pl-desc" {...shownAt(`${path}.description`)}>
          {effect.description}
        </div>
      )}
      {effect.provenance && <Provenance provenance={effect.provenance} path={`${path}.provenance`} />}
      {effect.capture && <Capture capture={effect.capture} />}
      <PayloadSamples view={effect.samples} path={`${path}.samples`} />
    </div>
  );
}

/** « mail:outbox → orderShare » : the trunk of the system, then its leaf apart. */
function SystemLabelText({ label }: { readonly label: SystemLabel }) {
  if (label.leaf === null) return <>{label.trunk}</>;
  return (
    <>
      {`${label.trunk} `}
      <span class="uc-silent-arrow">→</span> <span class="uc-silent-leaf">{label.leaf}</span>
    </>
  );
}

function Provenance({ provenance, path }: { readonly provenance: NonNullable<EffectShown['provenance']>; readonly path: string }) {
  const { translateKey, translate } = usePageContext();
  return (
    <>
      <div class="pl-prov">
        <b>{translateKey('box.exampleFor')}</b> <span {...shownAt(`${path}.example`)}>{provenance.example}</span>{' '}
        <span class="pl-prov-feat" {...shownAt(`${path}.feature`)}>
          {provenance.feature}
        </span>
      </div>
      {provenance.others && (
        <details class="pl-prov-more">
          <summary {...shownAt(`${path}.others.summary`)}>{translate(provenance.others.summary)}</summary>
          <ul class="pl-prov-l">
            {provenance.others.names.map((name, index) => (
              <li {...shownAt(`${path}.others.names.${index}`)}>{name}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Capture({ capture }: { readonly capture: NonNullable<EffectShown['capture']> }) {
  const { translateKey, translate, commands } = usePageContext();
  return (
    <div class="uc-pl-capture">
      <div class="uc-pl-capture-h">{translateKey('box.capture')}</div>
      <img src={capture.src} alt={translate(capture.alt)} onClick={() => commands[ENLARGE_CAPTURE_COMMAND]?.(capture.src)} />
    </div>
  );
}
