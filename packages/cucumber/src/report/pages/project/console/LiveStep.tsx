import { useState } from 'preact/hooks';
import type { ScenarioLine } from './run-console-view';
import { shownAt } from '../../../ui/text/shown';

/** A scenario the run played: a clickable line, its status and name, that unfolds its steps. */
export function LiveStep({ line, path }: { readonly line: ScenarioLine; readonly path: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="scn">
      <button type="button" class={open ? 'scn-h open' : 'scn-h'} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="caret">▶</span>
        <span class={line.tone} {...shownAt(`${path}.glyph`)}>
          {line.glyph}
        </span>
        <span class="name" {...shownAt(`${path}.name`)}>
          {line.name}
        </span>
      </button>
      <div class="scn-b" hidden={!open}>
        {line.noStep === null ? (
          line.steps.map((step, index) => (
            <div class={`scn-step ${step.tone}`} {...shownAt(`${path}.steps.${index}.glyph`, `${path}.steps.${index}.text`)}>
              {`${step.glyph} ${step.text}`}
            </div>
          ))
        ) : (
          <div class="scn-step st-other" {...shownAt(`${path}.noStep`)}>
            {line.noStep}
          </div>
        )}
      </div>
    </div>
  );
}
