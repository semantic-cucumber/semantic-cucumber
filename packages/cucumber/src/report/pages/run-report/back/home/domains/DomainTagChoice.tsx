import { useState } from 'preact/hooks';
import { usePageContext, type ViewText } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';
import { useHomeActions } from '../home-actions';
import { associateDomainTag } from './domain-tag-association';

/**
 * A domain without a tag takes one here, the tags its use cases call first: written in the domain's file by the
 * server. Only a served report offers it; a page read as a file has nobody to write.
 */
export function DomainTagChoice({
  domain,
  hint,
  choices,
  path,
}: {
  readonly domain: string;
  readonly hint: readonly ViewText[];
  readonly choices: readonly string[];
  readonly path: string;
}) {
  const { translateKey, translate, place } = usePageContext();
  const page = useHomeActions();
  const [sending, send] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  if (place.tagsAddress === null || choices.length === 0) return null;
  const address = place.tagsAddress;
  const associate = (tag: string) => {
    if (!tag) return;
    send(true);
    void associateDomainTag(address, domain, tag).then((association) => {
      if (association.kind === 'written') {
        setAnswer(translateKey(page.executed ? 'home.domain.tagWrittenNextRun' : 'home.domain.tagWritten', { file: association.file }));
        if (!page.executed) setTimeout(() => location.reload(), 1500);
        return;
      }
      send(false);
      setAnswer(association.kind === 'refused' ? association.reason : translateKey('home.domain.tagUnreachable'));
    });
  };
  return (
    <>
      <select
        class="home-dom-tag"
        data-domain={encodeURIComponent(domain)}
        title={hint.map(translate).join(' ')}
        data-shown-title={`${path}.hint`}
        {...shownAt(`${path}.choices`)}
        disabled={sending}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => associate((event.target as HTMLSelectElement).value)}
      >
        <option value="">{translateKey('home.domain.associateTag')}</option>
        {choices.map((tag) => (
          <option value={tag}>{tag}</option>
        ))}
      </select>
      {answer !== null && <span class="home-dom-written">{answer}</span>}
    </>
  );
}
