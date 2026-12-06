import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useCommand } from '../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import {
  arrangeCheckedAfterNaming,
  arrangeDataTranslated,
  arrangeOpeningOf,
  arrangeRefusalOf,
  arrangeScreenOf,
  arrangeWrittenOf,
  ARRANGE_COMMAND,
  ARRANGE_OFFERED_EVENT,
  hubAnswerOf,
  type ArrangeOpening,
  type ArrangeScreen,
  type ArrangeView,
  type ArrangeWritten,
  type HubAnswer,
  type HubAnswerShown,
} from './arrange-gestures';
import { ArrangeRows, WrittenFiles } from './ArrangeLists';

/** What the guard reads of the dialog: its view and what each gesture made it show. */
interface ArrangeShown {
  readonly view: ArrangeView;
  readonly opening: ArrangeOpening | null;
  readonly screen: ArrangeScreen | null;
  readonly written: ArrangeWritten | null;
  readonly refusal: string | null;
  readonly hub: HubAnswerShown | null;
}

type Shownable = HTMLElement & { shownView?: ArrangeShown };

/** The line under the repository: its note, the check going on, or the server's answer. */
interface HubLine {
  readonly text: string;
  readonly path: string;
}

/**
 * Arranging the projects into an application from the rail: a name, the projects ticked, what each will
 * do said on its line, then the files the server wrote. The page keeps no group: what it sends is written in the
 * projects' own files, to commit. Offered only on a served page — a page read as a file has no one to write.
 */
export function ArrangeDialog({ view }: { readonly view: ArrangeView }) {
  const { translate, place } = usePageContext();
  const data = useMemo(() => arrangeDataTranslated(view.data, translate), [view]);
  const opener = useRef<HTMLButtonElement & Shownable>(null);
  const dialog = useRef<HTMLDialogElement & Shownable>(null);
  const name = useRef<HTMLInputElement>(null);
  const hubUrl = useRef<HTMLInputElement>(null);
  const [offered, setOffered] = useState(false);
  const [opening, setOpening] = useState<ArrangeOpening | null>(null);
  const [application, setApplication] = useState('');
  const [checked, setChecked] = useState<Readonly<Record<string, boolean>>>({});
  const [screen, setScreen] = useState<ArrangeScreen | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [written, setWritten] = useState<ArrangeWritten | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [refusalShown, setRefusalShown] = useState(false);
  const [hub, setHub] = useState<HubAnswerShown | null>(null);
  const [hubLine, setHubLine] = useState<HubLine | null>(null);
  const [hubTone, setHubTone] = useState<string | undefined>(undefined);
  const [checking, setChecking] = useState(false);

  const draw = (ticked: Readonly<Record<string, boolean>>, typed: string) => {
    setChecked(ticked);
    setScreen(arrangeScreenOf(data, typed, ticked));
    setSaving(false);
  };
  const open = (opened: string, ticked?: readonly string[], reason?: string) => {
    const shown = arrangeOpeningOf(data, opened, ticked, reason);
    setOpening(shown);
    setApplication(opened || '');
    setDone(false);
    setRefusalShown(false);
    if (name.current) name.current.value = shown.name;
    if (hubUrl.current) hubUrl.current.value = shown.hub === null ? '' : shown.hub;
    draw({ ...shown.checked }, shown.name);
    dialog.current?.showModal();
    if (!opened) name.current?.focus();
  };
  // Lent to the page: the rail's hint and an application's home open the dialog on an application, its reason said.
  useCommand(ARRANGE_COMMAND, (opened: string, ticked?: readonly string[], reason?: string) => {
    if (place.served) open(opened, ticked, reason);
  });
  useLayoutEffect(() => {
    if (!place.served) return;
    setOffered(true);
    document.dispatchEvent(new Event(ARRANGE_OFFERED_EVENT));
  }, []);
  useLayoutEffect(() => {
    if (!offered) return;
    const shown: ArrangeShown = { view, opening, screen, written, refusal, hub };
    if (dialog.current) dialog.current.shownView = shown;
    if (opener.current) opener.current.shownView = shown;
  });

  const save = () => {
    setSaving(true);
    const members = data.projects.filter((project) => checked[project.id]).map((project) => project.id);
    fetch(data.address, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ application: (name.current?.value ?? '').trim(), members }),
    }).then(
      (response) =>
        response.text().then((text) => {
          if (response.ok) {
            setWritten(arrangeWrittenOf((JSON.parse(text) as { written: Parameters<typeof arrangeWrittenOf>[0] }).written, data.words));
            setDone(true);
          } else refuse(text);
        }),
      () => refuse(''),
    );
  };
  const refuse = (text: string) => {
    setRefusal(arrangeRefusalOf(text, data.words));
    setRefusalShown(true);
    setSaving(false);
  };
  // The repository is the application's: saved on its own, without arranging anything.
  const saveHub = () => {
    const answered = (answer: HubAnswer | null) => {
      const shown = hubAnswerOf(answer, data.words);
      setHub(shown);
      setChecking(false);
      setHubLine({ text: shown.text, path: 'hub.text' });
      if (shown.tone !== null) setHubTone(shown.tone);
    };
    setChecking(true);
    setHubLine({ text: data.words.checking, path: 'view.data.words.checking' });
    fetch(data.hubAddress, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ owner: { kind: 'application', name: application }, url: hubUrl.current?.value ?? '' }),
    }).then(
      (response) => response.json().then((answer: HubAnswer['body']) => answered({ ok: response.ok, body: answer })),
      () => answered(null),
    );
  };

  return (
    <>
      <button class="rail-arrange" id="arrangeOpen" type="button" hidden={!offered} {...shownAt('view.opener')} ref={opener} onClick={() => open('')}>
        {translate(view.opener)}
      </button>
      <dialog class="arrange" id="arrange" aria-labelledby="arrangeTitle" ref={dialog}>
        <div class="arrange-form" id="arrangeForm" hidden={done}>
          <h2 id="arrangeTitle" {...shownAt('view.title')}>
            {translate(view.title)}
          </h2>
          <label class="arrange-name" {...shownAt('view.name')}>
            {translate(view.name)}
            <input
              id="arrangeName"
              list="arrangeNames"
              autocomplete="off"
              placeholder={translate(view.placeholder)}
              ref={name}
              onInput={() => {
                const typed = name.current?.value ?? '';
                draw(arrangeCheckedAfterNaming(data, checked, typed), typed);
              }}
            />
          </label>
          <p class="arrange-suggest" id="arrangeSuggest" hidden={opening?.suggest == null} {...(opening === null ? {} : shownAt('opening.suggest'))}>
            {opening?.suggest ?? ''}
          </p>
          <datalist id="arrangeNames">
            {view.applications.map((known) => (
              <option value={known}></option>
            ))}
          </datalist>
          <div
            class="arrange-list"
            id="arrangeList"
            onChange={(event) => {
              const box = event.target as HTMLInputElement;
              draw({ ...checked, [box.getAttribute('data-id') ?? '']: box.checked }, name.current?.value ?? '');
            }}
          >
            {screen === null ? null : <ArrangeRows groups={screen.groups} />}
          </div>
          <div class="arrange-hub" id="arrangeHub" hidden={opening?.hub == null} data-application={opening === null ? undefined : application}>
            <label for="arrangeHubUrl" {...shownAt('view.hubLabel')}>
              {translate(view.hubLabel)}
            </label>
            <div class="arrange-hub-row">
              <input id="arrangeHubUrl" autocomplete="off" spellcheck={false} placeholder="git@gitlab.com:team/shop-semantic.git" ref={hubUrl} />
              <button class="btn" type="button" id="arrangeHubSave" disabled={checking} {...shownAt('view.hubSave')} onClick={saveHub}>
                {translate(view.hubSave)}
              </button>
            </div>
            <small id="arrangeHubSay" {...shownAt(hubLine === null ? 'view.hubNote' : hubLine.path)} class={hubTone}>
              {hubLine === null ? translate(view.hubNote) : hubLine.text}
            </small>
          </div>
          <p class="arrange-foot" {...shownAt('view.foot')}>
            <span id="arrangeCount" {...(screen === null ? {} : shownAt('screen.count'))}>
              {screen?.count ?? ''}
            </span>{' '}
            {translate(view.foot)}
          </p>
          <p class="arrange-error" id="arrangeError" hidden={!refusalShown} {...(refusal === null ? {} : shownAt('refusal'))}>
            {refusal ?? ''}
          </p>
          <div class="arrange-actions">
            <button class="btn btn-quiet" type="button" id="arrangeCancel" {...shownAt('view.cancel')} onClick={() => dialog.current?.close()}>
              {translate(view.cancel)}
            </button>
            <button
              class="btn primary"
              type="button"
              id="arrangeSave"
              disabled={saving || screen === null || screen.saveDisabled}
              {...shownAt('view.save')}
              onClick={save}
            >
              {translate(view.save)}
            </button>
          </div>
        </div>
        <div class="arrange-done" id="arrangeDone" hidden={!done}>
          <h2 {...shownAt('view.done')}>{translate(view.done)}</h2>
          <p id="arrangeDoneSay" {...(written === null ? {} : shownAt('written.said'))}>
            {written?.said ?? ''}
          </p>
          <ul class="arrange-files" id="arrangeFiles">
            {written === null ? null : <WrittenFiles written={written} />}
          </ul>
          <div class="arrange-actions">
            {/* The rail is drawn by the server: closing after a write shows the projects where their files now put them. */}
            <button class="btn primary" type="button" id="arrangeClose" {...shownAt('view.close')} onClick={() => location.reload()}>
              {translate(view.close)}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
