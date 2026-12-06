import { useContext } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import { AllowlistSettings, PushSettings } from './GitlabMocks';
import { GuideLiveContext } from '../trouble/guide-live';
import type { GuideFile, GuideLink, GuidePart } from '../ci-guide-view';

// Where the file's chip goes in a sentence translated whole: the sentence stays one for the translators.
const FILE_MARK = '\u0000';

function FileChip({ file }: { readonly file: GuideFile }) {
  return (
    <code class="guide-file" title={file.path}>
      <span class="guide-chip">{file.folder}</span>
      {`/${file.file}`}
    </code>
  );
}

function LinkOut({ link, path }: { readonly link: GuideLink; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <p>
      <a href={link.href} target="_blank" rel="noopener" {...shownAt(`${path}.label`)}>
        {translate(link.label)}
      </a>
    </p>
  );
}

function Say({ part, path }: { readonly part: Extract<GuidePart, { kind: 'say' }>; readonly path: string }) {
  const { translate } = usePageContext();
  const tone = part.tone === '' ? undefined : part.tone;
  if (part.file === undefined) {
    const sentence = (
      <p class={tone} {...shownAt(`${path}.text`)}>
        {part.then === undefined ? translate(part.text) : `${translate(part.text)} `}
      </p>
    );
    if (part.then === undefined) return sentence;
    return (
      <>
        {sentence}
        <LinkOut link={part.then} path={`${path}.then`} />
      </>
    );
  }
  const [before = '', after = ''] = translate({ ...part.text, params: { ...part.text.params, file: FILE_MARK } }).split(FILE_MARK);
  return (
    <p class={tone} {...shownAt(`${path}.text`)}>
      {before}
      <FileChip file={part.file} />
      {after}
    </p>
  );
}

/** The button that writes a step's file, busy until the steps are drawn again from it. */
function WriteButton({ root, label, path }: { readonly root: string; readonly label: string; readonly path: string }) {
  const live = useContext(GuideLiveContext);
  const busy = live !== null && live.writing === root;
  return (
    <button
      class={`btn primary${busy ? ' busy' : ''}`}
      type="button"
      data-guide-write={root}
      {...shownAt(`${path}.label`)}
      disabled={busy}
      {...(busy ? { 'aria-busy': 'true' as const } : {})}
      onClick={() => live?.write(root)}
    >
      {label}
    </button>
  );
}

/** What a step shows, in order. */
export function GuidePartOf({ part, path }: { readonly part: GuidePart; readonly path: string }) {
  const { translate, translateKey } = usePageContext();
  const live = useContext(GuideLiveContext);
  switch (part.kind) {
    case 'say':
      return <Say part={part} path={path} />;
    case 'code':
      return <pre {...shownAt(`${path}.text`)}>{part.text}</pre>;
    case 'write':
      return <WriteButton root={part.root} label={translate(part.label)} path={path} />;
    case 'link':
      return <LinkOut link={part.link} path={`${path}.link`} />;
    case 'settings':
      return (
        <ol class="guide-settings">
          {part.items.map((item, index) => (
            <li {...shownAt(`${path}.items.${index}`)}>{translate(item)}</li>
          ))}
        </ol>
      );
    case 'allowlist':
      return <AllowlistSettings projects={part.projects} aria={part.aria} />;
    case 'push':
      return <PushSettings aria={part.aria} />;
    case 'wait':
      return (
        <>
          <p class="guide-wait" id="guideWait">
            {translateKey(live !== null && live.arrived ? 'hub.guide.wait.arrived' : 'hub.guide.wait.waiting')}
          </p>
          <button class="btn primary" type="button" id="guideFetch" data-hub-fetch="" hidden={live === null || !live.arrived}>
            {translateKey('hub.line.fetch')}
          </button>
        </>
      );
  }
}
