import { MaskedText } from '../../../../../../../ui/components/MaskedText';
import type { SequenceDetailScreen } from '../sequence/sequence-screen-view';
import type { SamplesView } from './payload-view';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { PayloadSamples } from './PayloadSamples';

/** What a message of the sequence carried, its effects aside: they show as a payload does. */
export type SequenceDetailShown = Exclude<SequenceDetailScreen<SamplesView>, { readonly kind: 'effects' }>;

/** The detail of a message of the sequence: a request and its answer, an event, the rows written, or a span's attributes. */
export function SequenceDetail({ detail }: { readonly detail: SequenceDetailShown }) {
  const { translate } = usePageContext();
  if (detail.kind === 'rows')
    return (
      <div class="uc-pl-i">
        <div>
          <span class="uc-silent-sys" {...shownAt('title')}>
            {detail.title}
          </span>{' '}
          <span class="uc-silent-sum" {...shownAt('summary')}>
            {translate(detail.summary)}
          </span>
        </div>
        <PayloadSamples view={detail.table} path="table" />
      </div>
    );
  if (detail.kind === 'entry')
    return (
      <div class="seq-detail">
        <DetailTitle title={detail.title} aside={detail.sub} asidePath="sub" />
        <div class="seq-d-meta muted" {...shownAt('received')}>
          {translate(detail.received)}
        </div>
        <PrettyText text={detail.request} path="request" />
        <div class="seq-d-meta muted" style="margin-top:.6rem" {...shownAt('responseOf')}>
          {translate(detail.responseOf)}
        </div>
        <PrettyText text={detail.response} path="response" />
      </div>
    );
  if (detail.kind === 'message')
    return (
      <div class="seq-detail">
        <DetailTitle title={detail.title} aside={detail.topic} asidePath="topic" />
        <div class="seq-d-meta muted" {...shownAt('heading')}>
          {translate(detail.heading)}
        </div>
        <PrettyText text={detail.body} path="body" />
      </div>
    );
  return (
    <div class="seq-detail">
      <DetailTitle title={translate(detail.title)} aside={detail.target} asidePath="target" />
      {detail.declared && (
        <div class="seq-d-decl" {...shownAt('declared')}>
          {translate(detail.declared)}
        </div>
      )}
      <div class="seq-d-meta muted" {...shownAt('meta')}>
        {translate(detail.meta)}
      </div>
      {detail.attributes.length > 0 ? (
        detail.attributes.map(([key, value], index) => (
          <div class="seq-d-row">
            <span class="seq-d-k" {...shownAt(`attributes.${index}.0`)}>
              {key}
            </span>
            <span class="seq-d-v" {...shownAt(`attributes.${index}.1`)}>
              {value}
            </span>
          </div>
        ))
      ) : (
        <div class="muted" {...shownAt('empty')}>
          {detail.empty === null ? '' : translate(detail.empty)}
        </div>
      )}
    </div>
  );
}

function DetailTitle({ title, aside, asidePath }: { readonly title: string; readonly aside: string | null; readonly asidePath: string }) {
  return (
    <div class="seq-d-title" {...shownAt('title')}>
      {aside === null ? (
        title
      ) : (
        <>
          {`${title} `}
          <span class="muted" {...shownAt(asidePath)}>
            {aside}
          </span>
        </>
      )}
    </div>
  );
}

function PrettyText({ text, path }: { readonly text: string | null; readonly path: string }) {
  if (text === null) return <div class="muted">—</div>;
  return (
    <pre class="seq-d-pre" {...shownAt(path)}>
      <MaskedText text={text} />
    </pre>
  );
}
