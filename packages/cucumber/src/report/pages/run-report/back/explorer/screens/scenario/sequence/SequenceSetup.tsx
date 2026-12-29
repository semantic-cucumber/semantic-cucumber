import { serverRequest } from '../../../../../../../shell/served/server-request';
import type { Ref } from 'preact';
import { useState } from 'preact/hooks';
import type { SequenceScreen, SequenceSetupStepShown } from './sequence-screen-view';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { SetupIcon } from './SequenceIcons';
import { termsOf } from './sequence-layout';

type Setup = Extract<SequenceScreen, { kind: 'setup' }>;
type Quiet = Extract<SequenceScreen, { kind: 'setupQuiet' }>;

/** A command to copy, its button saying it was copied once the clipboard took it. */
function CopyableCommand({
  command,
  copy,
  path,
}: {
  readonly command: string;
  readonly copy: NonNullable<SequenceSetupStepShown['body']>['copy'];
  readonly path: string;
}) {
  const { translate, translateKey } = usePageContext();
  const [copied, setCopied] = useState(false);
  const copyCommand = () => {
    try {
      void navigator.clipboard.writeText(command).then(() => setCopied(true));
    } catch {
      // A page opened from a file may have no clipboard: the command stays to be selected by hand.
    }
  };
  return (
    <div class="seq-cmd">
      <code {...shownAt(`${path}.command`)}>{command}</code>
      <button type="button" class="seq-copy" {...shownAt(`${path}.copy`)} onClick={copyCommand}>
        {copied ? translateKey('sequence.setup.copied') : translate(copy)}
      </button>
    </div>
  );
}

/** Declares the trace in the project's configuration; the page reloads on success, the server reading the next step. */
function DeclareButton({ label, path, address }: { readonly label: string; readonly path: string; readonly address: string | null }) {
  const { translateKey } = usePageContext();
  const [refused, setRefused] = useState('');
  const declare = () => {
    if (address === null) return;
    const refusal = (reason: string) => setRefused(translateKey('sequence.setup.refused', { reason }));
    serverRequest(address, { method: 'POST' }).then(
      (response) => (response.ok ? location.reload() : response.text().then((text) => refusal(text || String(response.status)))),
      (error: unknown) => refusal(String(error)),
    );
  };
  return (
    <div class="seq-step-actions">
      <button type="button" class="seq-add" id="seqDeclare" {...shownAt(path)} onClick={declare}>
        {label}
      </button>
      <span id="seqDeclareState">{refused}</span>
    </div>
  );
}

function StepBody({
  body,
  path,
  address,
}: {
  readonly body: NonNullable<SequenceSetupStepShown['body']>;
  readonly path: string;
  readonly address: string | null;
}) {
  const { translate } = usePageContext();
  return (
    <>
      <p class="seq-step-text" {...shownAt(`${path}.text`)}>
        {termsOf(translate(body.text)).map((part) => (part.term ? <code class="seq-term">{part.text}</code> : part.text))}
      </p>
      <CopyableCommand command={body.command} copy={body.copy} path={path} />
      {body.note ? (
        <p class="seq-step-note" {...shownAt(`${path}.note`)}>
          {translate(body.note)}
        </p>
      ) : null}
      {body.add ? <DeclareButton label={translate(body.add)} path={`${path}.add`} address={address} /> : null}
    </>
  );
}

/**
 * The way to a sequence, every step shown from the start: met one at a time, the way looked shorter than it is. A
 * trace written proves the last three steps, which the library cannot check on their own.
 */
export function SequenceSetup({ screen, address, rootRef }: { readonly screen: Setup; readonly address: string | null; readonly rootRef: Ref<HTMLElement> }) {
  const { translate } = usePageContext();
  return (
    <section class="seq-setup" ref={rootRef}>
      <div class="seq-setup-head">
        <span class="seq-setup-icon">
          <SetupIcon />
        </span>
        <div>
          <h3 {...shownAt('title')}>{translate(screen.title)}</h3>
          <p class="seq-setup-intro" {...shownAt('intro')}>
            {translate(screen.intro)}
          </p>
        </div>
      </div>
      <div class="seq-setup-progress" {...shownAt('progress.label')}>
        <span class="seq-setup-bar">
          <span style={`width:${screen.progress.percent}%`}></span>
        </span>
        {translate(screen.progress.label)}
      </div>
      <ol class="seq-steps">
        {screen.steps.map((step, index) => (
          <li class={`seq-step ${step.state}`} data-step={step.key}>
            <span class="seq-step-mark" {...shownAt(`steps.${index}.mark`)}>
              {step.mark}
            </span>
            <div class="seq-step-content">
              <div class="seq-step-title" {...shownAt(`steps.${index}.title`)}>
                {translate(step.title)}
                {step.tag ? (
                  <span class="seq-step-tag" {...shownAt(`steps.${index}.tag`)}>
                    {translate(step.tag)}
                  </span>
                ) : null}
              </div>
              {step.body ? <StepBody body={step.body} path={`steps.${index}.body`} address={address} /> : null}
            </div>
          </li>
        ))}
      </ol>
      <p class={`seq-setup-next${screen.next.warn ? ' warn' : ''}`} {...shownAt('next.label')}>
        {translate(screen.next.label)}
      </p>
    </section>
  );
}

/** A run whose trace the library cannot take: why, without a way to follow. */
export function QuietSetup({ screen, rootRef }: { readonly screen: Quiet; readonly rootRef: Ref<HTMLElement> }) {
  const { translate } = usePageContext();
  return (
    <div class="seq-setup seq-setup-quiet" ref={rootRef as Ref<HTMLDivElement>}>
      <strong {...shownAt('title')}>{translate(screen.title)}</strong>
      <p {...shownAt('text')}>{translate(screen.text)}</p>
    </div>
  );
}
