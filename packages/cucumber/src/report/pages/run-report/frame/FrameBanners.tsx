import type { FrameBanner, FrameScreen } from './frame-view';
import { usePageContext } from '../../../shell/start/page-context';
import { spokenRunMoment } from '../../../ui/text/run-moment';
import { shownAt } from '../../../ui/text/shown';

/**
 * What the reader must know of the run before reading it: it played part of the suite, or its sources changed since.
 * Drawn by the browser: a partial run is said at the reader's time, which Node cannot know.
 */
export function FrameBanners({ view }: { readonly view: FrameScreen }) {
  return (
    <>
      {view.banners.map((banner, at) => (
        <Banner banner={banner} at={at} />
      ))}
    </>
  );
}

function Banner({ banner, at }: { readonly banner: FrameBanner; readonly at: number }) {
  const { translate, locale } = usePageContext();
  const title =
    banner.at === undefined
      ? translate(banner.title)
      : translate({ ...banner.title, params: { ...banner.title.params, date: spokenRunMoment(new Date(banner.at), new Date(), locale) } });
  return (
    <div id={banner.id} role="note" class="frame-banner" {...shownAt(`banners.${at}.note`)}>
      <b {...shownAt(`banners.${at}.title`)} data-shown-as={banner.at === undefined ? undefined : 'date'}>
        {title}
      </b>
      {'. '}
      {translate(banner.note)}
      {banner.link !== null && (
        <>
          {' '}
          <a href={banner.link.href} {...shownAt(`banners.${at}.link.text`)}>
            {translate(banner.link.text)}
          </a>
        </>
      )}
    </div>
  );
}
