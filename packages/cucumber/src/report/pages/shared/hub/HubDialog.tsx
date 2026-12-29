import type { Ref } from 'preact';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import type { ExchangeShown, HubScreen, HubStep, PagesChoiceTexts, WrittenFiles } from './hub-view';
import { GuideLink } from './GuideLink';

/** The bodies of the dialog, one shown at a time. */
export type HubBody = 'hubChoose' | 'hubCreate' | 'hubSaved' | 'hubDone';

/** What the dialog shows besides its view: the step, the reader's choices, and what the server answered. */
export interface HubDialogState {
  readonly body: HubBody | null;
  readonly kind: 'project' | 'application';
  readonly kindChosen: boolean;
  readonly tool: 'gitlab' | 'github';
  readonly toolChosen: boolean;
  readonly check: { readonly failed: boolean; readonly said: string; readonly detail?: string } | null;
  readonly checking: boolean;
  readonly written: WrittenFiles | null;
  readonly url: string;
  /** Whether the pages go with the results. */
  readonly pages: boolean;
  readonly exchange: ExchangeShown | null;
  readonly closable: boolean;
  readonly invited: boolean;
}

export interface HubDialogGestures {
  readonly close: () => void;
  readonly chooseKind: (kind: 'project' | 'application') => void;
  readonly next: () => void;
  readonly chooseTool: (tool: 'gitlab' | 'github') => void;
  readonly save: () => void;
  readonly choosePages: (pages: boolean) => void;
}

/** A class toggled on an element: none before the first gesture, empty once taken off. */
function toggled(on: boolean, touched: boolean): string | undefined {
  return on ? 'on' : touched ? '' : undefined;
}

function Steps({ steps, path }: { readonly steps: readonly HubStep[]; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <div class="hub-steps">
      {steps.map((step, at) => (
        <span class={step.current ? 'on' : undefined} {...shownAt(`${path}.${at}.label`)}>
          {translate(step.label)}
        </span>
      ))}
    </div>
  );
}

function FilesList({ files, path }: { readonly files: WrittenFiles; readonly path: string }) {
  return (
    <>
      <b {...shownAt(`${path}.said`)}>{files.said}</b>
      <ul>
        {files.files.map((file, at) => (
          <li>
            <b {...shownAt(`${path}.files.${at}.project`)}>{file.project}</b>
            <code {...shownAt(`${path}.files.${at}.file`)}>{file.file}</code>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The guided procedure: what the repository holds (a project of none), its creation, the files written, the exchange. */
function GitDetail({ detail, id, path }: { readonly detail: string | undefined; readonly id: string; readonly path: string }) {
  return detail === undefined ? null : (
    <pre class="hub-detail" id={id} {...shownAt(path)}>
      {detail}
    </pre>
  );
}

function ExchangeOutcome({ exchange }: { readonly exchange: ExchangeShown | null }) {
  return (
    <>
      <p
        class={exchange === null ? 'hub-check' : `hub-check ${exchange.state}`}
        id="hubOutcome"
        role="status"
        {...(exchange === null || exchange.files !== null ? {} : shownAt('exchange.said'))}
      >
        {exchange === null ? null : exchange.files === null ? exchange.said : <FilesList files={exchange.files} path="exchange.files" />}
      </p>
      <GitDetail detail={exchange?.detail} id="hubDetail" path="exchange.detail" />
    </>
  );
}

function PagesChoice(props: { readonly texts: PagesChoiceTexts; readonly pages: boolean; readonly hidden: boolean; readonly onChoose: (pages: boolean) => void }) {
  const { translate } = usePageContext();
  const { texts, pages, hidden, onChoose } = props;
  const option = (value: boolean, name: 'with' | 'without', say: 'withSay' | 'withoutSay') => (
    <label class={pages === value ? 'on' : undefined}>
      <input type="radio" name="hubPages" value={name} checked={pages === value} onChange={() => onChoose(value)} />
      <b {...shownAt(`saved.pages.${name}`)}>{translate(texts[name])}</b>
      <small {...shownAt(`saved.pages.${say}`)}>{translate(texts[say])}</small>
    </label>
  );
  return (
    <div class="hub-choice" id="hubPages" role="radiogroup" aria-labelledby="hubPagesQuestion" hidden={hidden}>
      <p id="hubPagesQuestion" {...shownAt('saved.pages.question')}>
        {translate(texts.question)}
      </p>
      {option(false, 'without', 'withoutSay')}
      {option(true, 'with', 'withSay')}
    </div>
  );
}

export function HubDialog(props: {
  readonly screen: HubScreen;
  readonly guide: string;
  readonly state: HubDialogState;
  readonly gestures: HubDialogGestures;
  readonly dialog: Ref<HTMLDialogElement>;
  readonly joining: Ref<HTMLInputElement>;
  readonly url: Ref<HTMLInputElement>;
}) {
  const { translate } = usePageContext();
  const { screen, state, gestures } = props;
  const { choose, create, saved, done } = screen;
  const close = (path: string, text: string) => (
    <button class="btn btn-quiet" type="button" data-hub-close="" {...shownAt(path)} onClick={gestures.close}>
      {text}
    </button>
  );
  return (
    <dialog class="hub" id="hub" aria-labelledby="hubTitle" ref={props.dialog}>
      {choose === null ? null : (
        <div class="hub-body" id="hubChoose" hidden={state.body !== 'hubChoose'}>
          <Steps steps={choose.steps} path="choose.steps" />
          <h2 {...shownAt('choose.title')}>{translate(choose.title)}</h2>
          <p {...shownAt('choose.intro')}>{translate(choose.intro)}</p>
          <div
            class="hub-choice"
            id="hubKinds"
            onChange={(event) =>
              gestures.chooseKind(
                (event.currentTarget as HTMLElement).querySelector<HTMLInputElement>('input[value=application]')?.checked === true ? 'application' : 'project',
              )
            }
          >
            <label class={toggled(state.kind === 'project', state.kindChosen)}>
              <input type="radio" name="hubKind" value="project" checked={state.kind === 'project'} />
              <b {...shownAt('choose.project')}>{translate(choose.project)}</b>
              <small {...shownAt('choose.projectSay')}>{translate(choose.projectSay)}</small>
            </label>
            <label class={toggled(state.kind === 'application', state.kindChosen)}>
              <input type="radio" name="hubKind" value="application" checked={state.kind === 'application'} />
              <b {...shownAt('choose.application')}>{translate(choose.application)}</b>
              <small {...shownAt('choose.applicationSay')}>{translate(choose.applicationSay)}</small>
              <input
                type="text"
                id="hubJoining"
                list="hubApplications"
                autocomplete="off"
                placeholder={translate(choose.placeholder)}
                ref={props.joining}
                onInput={() => gestures.chooseKind('application')}
              />
            </label>
          </div>
          <datalist id="hubApplications">
            {choose.applications.map((application) => (
              <option value={application}></option>
            ))}
          </datalist>
          <div class="hub-row">
            {close('choose.cancel', translate(choose.cancel))}
            <button class="btn primary" type="button" id="hubNext" {...shownAt('choose.next')} onClick={gestures.next}>
              {translate(choose.next)}
            </button>
          </div>
        </div>
      )}
      <div class="hub-body" id="hubCreate" hidden={state.body !== 'hubCreate'}>
        <Steps steps={create.steps} path="create.steps" />
        <h2 id="hubTitle" {...shownAt('create.title')}>
          {translate(create.title)}
        </h2>
        <p {...shownAt('create.say')}>{translate(create.say)}</p>
        <div class="hub-tabs" id="hubTabs">
          {create.tools.map((tool, at) => (
            <button
              type="button"
              class={toggled(state.tool === tool.tool, state.toolChosen)}
              data-tool={tool.tool}
              {...shownAt(`create.tools.${at}.name`)}
              onClick={() => gestures.chooseTool(tool.tool)}
            >
              {tool.name}
            </button>
          ))}
        </div>
        {create.tools.map((tool, at) => (
          <ol class="hub-howto" id={`hubHow-${tool.tool}`} hidden={state.tool !== tool.tool}>
            {tool.steps.map((step, rank) => (
              <li {...shownAt(`create.tools.${at}.steps.${rank}.text create.tools.${at}.steps.${rank}.note`)}>
                {translate(step.text)}
                <small>{translate(step.note)}</small>
              </li>
            ))}
          </ol>
        ))}
        <label class="hub-field" {...shownAt('create.label create.note')}>
          {translate(create.label)}
          <input id="hubUrl" autocomplete="off" spellcheck={false} placeholder="git@gitlab.com:team/shop-semantic.git" value={create.url} ref={props.url} />
          <small>{translate(create.note)}</small>
        </label>
        <p
          class={state.check === null ? 'hub-check' : `hub-check${state.check.failed ? ' ko' : ''}`}
          id="hubError"
          hidden={state.check === null}
          {...(state.check === null ? {} : shownAt('check.said'))}
        >
          {state.check?.said ?? ''}
        </p>
        <GitDetail detail={state.check?.detail} id="hubErrorDetail" path="check.detail" />
        <div class="hub-row">
          {close('create.cancel', translate(create.cancel))}
          <button class="btn primary" type="button" id="hubSave" disabled={state.checking} {...shownAt('create.verify')} onClick={gestures.save}>
            {translate(create.verify)}
          </button>
        </div>
      </div>
      <div class="hub-body" id="hubSaved" hidden={state.body !== 'hubSaved'}>
        <Steps steps={saved.steps} path="saved.steps" />
        <h2 {...shownAt('saved.title')}>{translate(saved.title)}</h2>
        <div class="hub-check ok" id="hubFiles">
          {state.written === null ? null : <FilesList files={state.written} path="written" />}
        </div>
        <p class="hub-warn" id="hubWarning" hidden={state.written !== null && !state.url} {...shownAt('saved.warning')}>
          {translate(saved.warning)}
        </p>
        <PagesChoice texts={saved.pages} pages={state.pages} hidden={state.written !== null && !state.url} onChoose={gestures.choosePages} />
        <div class="hub-row">
          {close('saved.later', translate(saved.later))}
          <button class="btn primary" type="button" data-hub-publish="" hidden={state.written !== null && !state.url} {...shownAt('saved.publish')}>
            {translate(saved.publish)}
          </button>
        </div>
      </div>
      <div class="hub-body" id="hubDone" hidden={state.body !== 'hubDone'}>
        <h2 id="hubDoneTitle" {...shownAt(state.exchange === null ? 'done.title' : 'exchange.title')}>
          {state.exchange === null ? translate(done.title) : state.exchange.title}
        </h2>
        <ExchangeOutcome exchange={state.exchange} />
        {done.invite === null ? null : (
          <div class="hub-invite" id="hubInvite" hidden={!state.invited}>
            <p {...shownAt('done.invite.said')}>{translate(done.invite.said)}</p>
            <GuideLink href={props.guide} classes="btn" said={translate(done.invite.guide)} path="done.invite.guide" />
          </div>
        )}
        <div class="hub-row" id="hubDoneClose" hidden={!state.closable}>
          <button class="btn primary" type="button" data-hub-close="" {...shownAt('done.close')} onClick={gestures.close}>
            {translate(done.close)}
          </button>
        </div>
      </div>
    </dialog>
  );
}
