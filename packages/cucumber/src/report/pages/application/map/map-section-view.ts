import type { ApplicationMapView } from './application-map';
import { applicationMapScreenOf, type ExchangeMapTexts } from './application-map-screen-view';
import { exchangeGeometry } from './drawing/exchange-geometry';
import { exchangeMap } from './drawing/exchange-map';
import type { Listed, CatalogText } from '../../../../support/view-text';
import { mapDataOf, ORIGIN_SPACE } from './drawing/map-data';
import { textsTranslated } from './map-texts';
import type { MapSectionView } from './MapSection';

/** The map's section as Node works it out once: its screen and what its gestures read, in keys; its drawing, said. */
export function mapSectionViewOf(view: ApplicationMapView, translate: (text: CatalogText | Listed) => string): MapSectionView {
  const geometry = exchangeGeometry(view.exchanges, ORIGIN_SPACE);
  const screen = applicationMapScreenOf(view.exchanges, view.proofs ?? [], geometry, view.application);
  if (screen.board === null) return { screen, data: null };
  const texts = textsTranslated(screen.board.drawing, translate) as ExchangeMapTexts<string>;
  return { screen, data: mapDataOf(view, geometry), drawing: exchangeMap(view.exchanges, geometry, texts, 'board.drawing') };
}

/** The section as the page embeds it: its drawing left out, written once in the page where the browser reads it back. */
export function mapSectionInPage(view: MapSectionView): MapSectionView {
  const { drawing: _, ...embedded } = view;
  return embedded;
}
