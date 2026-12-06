import { MaskedText } from '../../../../../../../ui/components/MaskedText';
import type { ScriptLineShown, ScriptSystemShown } from './script-view';
import { useShowPayload } from '../payload/show-payload';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { keywordClassOf } from './keyword-class';
import { useShowWarnings } from './script-commands';

/** A step as written: its mark, its keyword coloured by its role, its text with its actors, what it touches, its error. */
export function GherkinLine({ line, path }: { readonly line: ScriptLineShown; readonly path: string }) {
  const { translate } = usePageContext();
  const showWarnings = useShowWarnings();
  const warned = line.warnings !== null && line.warnings.items.length > 0;
  const keys = line.systems.map((system) => system.key);
  const marks = {
    ...(warned ? { 'data-w': encodeURIComponent(JSON.stringify(line.warnings!.items.map((warning) => ({ k: warning.kind, m: translate(warning.message) })))) } : {}),
    ...(keys.length > 0 ? { 'data-systems': encodeURIComponent(JSON.stringify(keys)) } : {}),
    // The action step is the use case itself: it points at the core, not at a system.
    ...(line.core !== null ? { 'data-core': '' } : {}),
  };
  return (
    <>
      <div
        class={`gk-line${warned ? ' gk-hasw' : ''}${line.state ? ` gk-${line.state}` : ''}`}
        {...marks}
        {...(warned ? { onClick: () => showWarnings(line.warnings) } : {})}
      >
        <span class="gk-st-cell">
          {line.mark && (
            <span
              class={`gk-st gk-st-${line.mark.tone}`}
              title={translate(line.mark.title)}
              data-shown-title={`${path}.mark.title`}
              {...shownAt(`${path}.mark.glyph`)}
            >
              {line.mark.glyph}
            </span>
          )}
        </span>
        <span class={`gk-kw ${keywordClassOf(line.role)}`} {...shownAt(`${path}.keyword`)}>
          {line.keyword}
        </span>
        <span class="gk-txt" {...shownAt(...line.parts.map((_part, index) => `${path}.parts.${index}.text`))}>
          {line.parts.map((part, index) =>
            part.actor ? (
              <span class="gk-actor" {...shownAt(`${path}.parts.${index}.text`)}>
                <PersonIcon />
                {part.text}
              </span>
            ) : (
              part.text
            ),
          )}
          {warned && <span class="gk-warn">⚠</span>}
        </span>
        <StepTarget line={line} path={path} />
      </div>
      {line.error !== null && (
        <pre class="gk-err" {...shownAt(`${path}.error`)}>
          <MaskedText text={line.error} />
        </pre>
      )}
    </>
  );
}

function StepTarget({ line, path }: { readonly line: ScriptLineShown; readonly path: string }) {
  const { translate } = usePageContext();
  if (line.systems.length > 0)
    return (
      <span class="gk-syss">
        {'→ '}
        {line.systems.map((system, index) => (
          <StepSystem system={system} path={`${path}.systems.${index}`} />
        ))}
      </span>
    );
  if (line.core !== null)
    return (
      <span class="gk-syss" {...shownAt(`${path}.core`)}>
        {`→ ${translate(line.core)}`}
      </span>
    );
  return <span></span>;
}

/** A system the step touches: clickable to its payload, struck through for a verified absence. */
function StepSystem({ system, path }: { readonly system: ScriptSystemShown; readonly path: string }) {
  const showPayload = useShowPayload();
  const carried = system.payloads.length > 0;
  const open = (event: MouseEvent) => {
    // A system's payload, not the warning of its line.
    event.stopPropagation();
    showPayload(system.payloads);
  };
  return (
    <span
      class={`gk-sys${system.absent ? ' gk-sys-absent' : ''}${carried ? ' gk-sys-cl' : ''}`}
      title={system.key}
      {...(carried ? { 'data-pl': encodeURIComponent(JSON.stringify(system.payloads)), onClick: open } : {})}
      {...shownAt(`${path}.title`)}
    >
      {system.sub ? (
        <>
          {`${system.title} · `}
          <code {...shownAt(`${path}.sub`)}>{system.sub}</code>
        </>
      ) : (
        system.title
      )}
    </span>
  );
}

function PersonIcon() {
  return (
    <svg viewBox="0 0 16 16">
      <circle cx="8" cy="5" r="2.5" />
      <path d="M3 13.2a5 5 0 0 1 10 0" />
    </svg>
  );
}
