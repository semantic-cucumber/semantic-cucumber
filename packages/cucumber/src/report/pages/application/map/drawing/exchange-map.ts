import type { ApplicationExchanges } from '../../../../../model/judgements/application/application-exchanges';
import {
  LABEL_HEIGHT,
  LINE_HEIGHT,
  ROUTES_SHOWN,
  type DrawnCall,
  type DrawnIncoming,
  type DrawnTrunk,
  type DrawnUncalled,
  type ExchangeGeometry,
} from './exchange-geometry';
import { shownAt } from '../../../../ui/text/html-text';
import { mapElementId } from '../map-elements';
import { servicesDrawn, type ExchangeMapTexts } from '../application-map-screen-view';
import { linkKindsOf } from '../../../../../model/judgements/application/map-judgements';
import exchangeStyle from './exchange-map.css';
import { escapeHtml } from '../../../../../support/html-escape';

/** The map's drawing, placed from its texts; `at` names where the page's view holds them. */
export function exchangeMap(exchanges: ApplicationExchanges, geometry: ExchangeGeometry, texts: ExchangeMapTexts<string>, at: string): string {
  const { width, height, nodes, arrows, calls, incoming, uncalled, trunks } = geometry;
  const drawn = arrows.map((arrow, index) => {
    const said = texts.arrows[index]!;
    const ends = `data-event="${escapeHtml(arrow.eventId)}" data-from="${escapeHtml(arrow.fromService)}"${arrow.toService === undefined ? '' : ` data-to="${escapeHtml(arrow.toService)}"`}`;
    const text = arrow.label === undefined || said.label === null ? '' : `<text x="${arrow.label.x}" y="${arrow.label.y + arrow.label.height - 1}"${shownAt(`${at}.arrows.${index}.label`)}>${escapeHtml(said.label)}</text>`;
    const outside = said.outside === null ? '' : `<title${shownAt(`${at}.arrows.${index}.outside`)}>${escapeHtml(said.outside)}</title>`;
    return `<g class="edge${arrow.loose ? ' loose' : ''}" data-element="${mapElementId('edge', index)}" data-edge="${index}" ${ends} tabindex="0" role="button">${outside}<path d="${arrow.route}" marker-end="url(#${arrow.loose ? 'arrow-loose' : 'arrow'})"/><path class="hit" d="${arrow.route}"/>${text}</g>`;
  });
  const nowheres = [...new Map(arrows.flatMap((arrow) => (arrow.nowhere === undefined ? [] : [[arrow.fromService, arrow.nowhere] as const]))).values()].map(
    (box, index) => `<g class="nowhere" transform="translate(${box.x},${box.y})"><rect width="${box.width}" height="${box.height}"/><text x="9" y="${box.height / 2 + 4}"${shownAt(`${at}.nowheres.${index}`)}>${escapeHtml(texts.nowheres[index]!)}</text></g>`,
  );
  const kinds = linkKindsOf(exchanges);
  const boxes = servicesDrawn(exchanges, nodes).map(({ node }, index) => {
    const { name, sub, said, front } = texts.nodes[index]!;
    const path = `${at}.nodes.${index}`;
    const top = node.height / 2 - 6;
    return `<g class="node${node.measured ? '' : ' grey'}${node.partial === undefined ? '' : ' partial'}${node.partner === undefined ? '' : ' partner'}" data-element="${mapElementId('node', nodes.indexOf(node))}" data-service="${escapeHtml(node.name)}" data-links="${[...(kinds.get(node.name) ?? [])].sort().join(' ')}" transform="translate(${node.x},${node.y})"><title${shownAt(`${path}.said`)}>${escapeHtml(said)}</title><rect width="${node.width}" height="${node.height}"/><text class="node-name" x="12" y="${top + 4}"${shownAt(`${path}.name`)}>${escapeHtml(name)}</text><text class="node-sub" x="12" y="${top + 20}"${shownAt(`${path}.sub`)}>${escapeHtml(sub)}</text>${front === null ? '' : frontIcon(node.width, front, `${path}.front`)}</g>`;
  });
  const callMarkers = calls.length === 0 ? '' : `${marker('arrow-link')}${marker('arrow-suspect')}${marker('arrow-outside')}${marker('arrow-ambiguous')}`;
  const incomingMarker = `${incoming.length === 0 ? '' : marker('arrow-incoming')}${uncalled.length === 0 ? '' : marker('arrow-uncalled')}`;
  return `<svg class="map" viewBox="0 0 ${width} ${height}" style="max-width:${width}px;min-width:${width}px" role="img" aria-label="${escapeHtml(texts.title)}"><defs>${marker('arrow')}${marker('arrow-loose')}${callMarkers}${incomingMarker}</defs>${drawn.join('')}${nowheres.join('')}${trunks.map((trunk, index) => drawnTrunk(trunk, index, texts, at)).join('')}${drawnIncoming(incoming, texts, at)}${drawnUncalled(uncalled, texts, at)}${calls.map((call, index) => drawnCall(call, index, texts, at)).join('')}${calls.map((call, index) => routeStack(call, index, texts, at)).join('')}${boxes.join('')}</svg>`;
}

/** What a shared event's branches run together: drawn by its branches, it adds the name and a place to click them all. */
function drawnTrunk(trunk: DrawnTrunk, index: number, texts: ExchangeMapTexts<string>, at: string): string {
  const label = texts.trunks[index]!.label;
  const text = trunk.label === undefined || label === null ? '' : `<text x="${trunk.label.x}" y="${trunk.label.y + trunk.label.height - 1}"${shownAt(`${at}.trunks.${index}.label`)}>${escapeHtml(label)}</text>`;
  return `<g class="trunk" data-element="${mapElementId('trunk', index)}" data-trunk="${index}" data-from="${escapeHtml(trunk.fromService)}" data-event="${escapeHtml(trunk.eventId)}" tabindex="0" role="button"><path class="hit" d="${trunk.route}"/>${text}</g>`;
}

/** A screen at the top right of a front's box: where the application's users come in, as the rail marks it. */
function frontIcon(width: number, said: string, path: string): string {
  return `<g class="node-front" transform="translate(${width - 22},6)"><title${shownAt(path)}>${escapeHtml(said)}</title><rect x="1" y="1" width="14" height="9" rx="1"/><path d="M5.5 13.5h5M8 10v3.5"/></g>`;
}

/** The arrows from outside, then each emitter's box once: several arrows may leave a same declared emitter. */
function drawnIncoming(incoming: readonly DrawnIncoming[], texts: ExchangeMapTexts<string>, at: string): string {
  const arrows = incoming.map((arrow, index) => {
    const said = texts.incoming[index]!;
    const text = `<text x="${arrow.label.x}" y="${arrow.label.y + arrow.label.height - 1}"${shownAt(`${at}.incoming.${index}.label`)}>${escapeHtml(said.label)}</text>`;
    const ends = `data-to="${escapeHtml(arrow.toService)}"${arrow.producer === undefined ? '' : ` data-producer="${escapeHtml(arrow.producer)}"`}`;
    return `<g class="incoming${arrow.push ? ' push' : ''}" data-element="${mapElementId('incoming', index)}" data-incoming="${index}" ${ends} tabindex="0" role="button"><title${shownAt(`${at}.incoming.${index}.title`)}>${escapeHtml(said.title)}</title><path d="${arrow.route}" marker-end="url(#arrow-incoming)"/><path class="hit" d="${arrow.route}"/>${text}</g>`;
  });
  const sources = [...new Map(incoming.filter((arrow) => !arrow.fromService).map((arrow) => [`${arrow.source.x},${arrow.source.y}`, arrow])).values()].map(
    (arrow, index) =>
      `<g class="source${arrow.producer === undefined ? ' unknown' : ''}" transform="translate(${arrow.source.x},${arrow.source.y})"><rect width="${arrow.source.width}" height="${arrow.source.height}"/><text x="9" y="${arrow.source.height / 2 + 4}"${shownAt(`${at}.sources.${index}`)}>${escapeHtml(texts.sources[index]!)}</text></g>`,
  );
  return `${arrows.join('')}${sources.join('')}`;
}

function drawnUncalled(uncalled: readonly DrawnUncalled[], texts: ExchangeMapTexts<string>, at: string): string {
  return uncalled
    .map((arrow, index) => {
      const said = texts.uncalled[index]!;
      const path = `${at}.uncalled.${index}`;
      const text = `<text x="${arrow.label.x}" y="${arrow.label.y + arrow.label.height - 1}"${shownAt(`${path}.label`)}>${escapeHtml(said.label)}</text>`;
      const caller = `<g class="source unknown caller" transform="translate(${arrow.source.x},${arrow.source.y})"><rect width="${arrow.source.width}" height="${arrow.source.height}"/><text x="9" y="${arrow.source.height / 2 + 4}"${shownAt(`${path}.caller`)}>${escapeHtml(said.caller)}</text></g>`;
      return `<g class="uncalled" data-element="${mapElementId('uncalled', index)}" data-uncalled="${index}" data-to="${escapeHtml(arrow.toService)}" tabindex="0" role="button"><title${shownAt(`${path}.title`)}>${escapeHtml(said.title)}</title><path d="${arrow.route}" marker-end="url(#arrow-uncalled)"/><path class="hit" d="${arrow.route}"/>${text}</g>${caller}`;
    })
    .join('');
}

function drawnCall(call: DrawnCall, index: number, texts: ExchangeMapTexts<string>, at: string): string {
  const said = texts.calls[index]!;
  const path = `${at}.calls.${index}`;
  const candidates = call.candidates === undefined ? '' : ` data-candidates="${escapeHtml(call.candidates.join(','))}"`;
  const ends = `data-from="${escapeHtml(call.fromService)}"${call.toService === undefined ? '' : ` data-to="${escapeHtml(call.toService)}"`}${call.system === undefined ? '' : ` data-system="${escapeHtml(call.system)}"`}${candidates}`;
  const text = said.label === null ? '' : `<text x="${call.label.x}" y="${call.label.y + LABEL_HEIGHT - 1}"${shownAt(`${path}.label`)}>${escapeHtml(said.label)}</text>`;
  const outside =
    call.api === undefined || said.api === null
      ? ''
      : `<g class="api${call.kind === 'ambiguous' ? ' ambiguous' : ''}" transform="translate(${call.api.x},${call.api.y})"><rect width="${call.api.width}" height="${call.api.height}"/><text class="call-out" x="9" y="${call.api.height / 2 + 4}"${shownAt(`${path}.api`)}>${escapeHtml(said.api)}</text></g>`;
  return `<g class="call ${call.kind}" data-element="${mapElementId('call', index)}" data-call="${index}" ${ends} tabindex="0" role="button"><path d="${call.route}" marker-end="url(#arrow-${call.kind})"/><path class="hit" d="${call.route}"/>${text}</g>${outside}`;
}

/**
 * The routes of an arrow that carries several, named one under the other beside it: each name stands for its route, a
 * click on it as on the route. Past the room, one line more says how many are not named, and opens the arrow.
 */
function routeStack(call: DrawnCall, index: number, texts: ExchangeMapTexts<string>, at: string): string {
  if (call.routes.length < 2) return '';
  const said = texts.calls[index]!;
  const path = `${at}.calls.${index}`;
  const baseline = (slot: number) => call.label.y + slot * LINE_HEIGHT + LABEL_HEIGHT - 1;
  const lines = said.routes.map((route, rank) => {
    const beyond = rank >= ROUTES_SHOWN ? ' beyond' : '';
    const never = route.neverCalled ? ' never' : '';
    return `<g class="route${beyond}${never}" data-element="${mapElementId('route', index, rank)}" data-call="${index}" data-route="${escapeHtml(route.written)}" tabindex="0" role="button"><title${shownAt(`${path}.routes.${rank}.written`)}>${escapeHtml(route.written)}</title><text x="${call.label.x}" y="${baseline(Math.min(rank, ROUTES_SHOWN - 1))}"${shownAt(`${path}.routes.${rank}.name`)}>${escapeHtml(route.name)}</text></g>`;
  });
  const more =
    said.more === null
      ? ''
      : `<g class="routes-more" data-element="${mapElementId('more', index)}" data-call="${index}" tabindex="0" role="button"><text x="${call.label.x}" y="${baseline(ROUTES_SHOWN)}"${shownAt(`${path}.more`)}>${escapeHtml(said.more)}</text></g>`;
  return `<g class="routes ${call.kind}" data-call="${index}" data-top="${baseline(0)}" data-step="${LINE_HEIGHT}" data-room="${ROUTES_SHOWN}">${lines.join('')}${more}</g>`;
}

function marker(id: string): string {
  return `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto"><path d="M0,0 L10,5 L0,10 Z" class="${id}"/></marker>`;
}

/** The map's looks, in the tokens of the page. */
export const EXCHANGE_STYLE: string = exchangeStyle;
