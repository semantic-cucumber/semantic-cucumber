import type { DetailBlock, SequenceArrow, SequenceView } from '@semantic-cucumber/cucumber/lsp-protocol';

import { escapeHtml } from './escape-html';

type DrawnSequence = Exclude<SequenceView, { unavailable: string }>;
type Shape = DrawnSequence['participants'][number]['shape'];

const COLUMN_WIDTH = 210;
const MARGIN_X = 115;
const HEAD_TOP = 14;
const HEAD_HEIGHT = 48;
const LIFELINE_TOP = HEAD_TOP + HEAD_HEIGHT;
const ROW_HEIGHT = 54;
const FLOW_TOP = LIFELINE_TOP + 26;
const COLOURED = new Set(['http.in', 'http.out', 'db', 'messaging.publish', 'messaging.consume']);

export function renderSequenceView(view: SequenceView): string {
  if ('unavailable' in view) return `<div class="seq-empty">${escapeHtml(view.unavailable)}</div>`;
  const templates = view.arrows.map((arrow, index) => `<template id="seq-detail-${index}" data-title="${escapeHtml(arrow.detail.title)}">${arrow.detail.blocks.map(renderBlock).join('')}</template>`).join('');
  const technical =
    view.technical === undefined
      ? ''
      : `<details class="seq-technical"><summary>${escapeHtml(view.technical.heading)}</summary><ul>${view.technical.calls.map((call) => `<li>${escapeHtml(call)}</li>`).join('')}</ul></details>`;
  return `<div class="seq-view">${renderDiagram(view)}<p class="seq-foot">${escapeHtml(view.foot)}</p>${technical}${templates}</div>`;
}

function renderDiagram(view: DrawnSequence): string {
  const width = MARGIN_X * 2 + (view.participants.length - 1) * COLUMN_WIDTH;
  const height = FLOW_TOP + view.arrows.length * ROW_HEIGHT + 20;
  const columnX = (index: number) => MARGIN_X + index * COLUMN_WIDTH;
  const heads = view.participants
    .map((participant, index) => {
      const x = columnX(index);
      return (
        `<line class="seq-life" x1="${x}" y1="${LIFELINE_TOP}" x2="${x}" y2="${height - 12}"/>` +
        `<g class="seq-head${participant.shape === 'sut' ? ' seq-head-sut' : ''}"><rect x="${x - 90}" y="${HEAD_TOP}" width="180" height="${HEAD_HEIGHT}" rx="7"/>` +
        participantIcon(participant.shape, x, HEAD_TOP + 15) +
        `<text x="${x}" y="${HEAD_TOP + 38}" text-anchor="middle">${escapeHtml(truncate(participant.label, 24))}<title>${escapeHtml(participant.label)}</title></text></g>`
      );
    })
    .join('');
  const rows = view.arrows
    .map((arrow, index) => {
      const top = FLOW_TOP + index * ROW_HEIGHT;
      const colour = COLOURED.has(arrow.category) ? arrow.category.replace('.', '-') : 'other';
      return `<g class="seq-hit seq-c-${colour}" data-detail="${index}"><rect class="seq-row" x="0" y="${top}" width="${width}" height="${ROW_HEIGHT}"/>${renderArrow(arrow, columnX(arrow.from), columnX(arrow.to), top + 22)}</g>`;
    })
    .join('');
  return `<svg class="seq-svg" viewBox="0 0 ${width} ${height}" style="max-width:${width}px">${heads}${rows}</svg>`;
}

function renderArrow(arrow: SequenceArrow, from: number, to: number, y: number): string {
  const room = Math.max(16, Math.floor(Math.abs(to - from) / 6.2));
  const rightwards = to > from;
  const label = (text: string, extraClass = '') =>
    `<text class="seq-label${extraClass}" x="${(from + to) / 2}" y="${y - 6}" text-anchor="middle">${escapeHtml(truncate(text, room))}<title>${escapeHtml(arrow.label)}</title></text>`;
  switch (arrow.kind) {
    case 'self':
      return (
        `<path class="seq-message" d="M${from} ${y} h44 v16 h-44"/>${arrowHead(from, y + 16, false)}` +
        `<text class="seq-label" x="${from + 52}" y="${y - 3}">${escapeHtml(truncate(arrow.label, 30))}<title>${escapeHtml(arrow.label)}</title></text>`
      );
    case 'roundtrip':
      return (
        `<line class="seq-message" x1="${from}" y1="${y}" x2="${to}" y2="${y}"/>${arrowHead(to, y, rightwards)}${label(arrow.label)}` +
        `<line class="seq-return" x1="${to}" y1="${y + 18}" x2="${from}" y2="${y + 18}"/>${arrowHead(from, y + 18, !rightwards)}`
      );
    case 'call':
    case 'oneway':
      return `<line class="seq-message" x1="${from}" y1="${y}" x2="${to}" y2="${y}"/>${arrowHead(to, y, rightwards)}${label(arrow.label)}`;
    case 'return':
      return `<line class="seq-return" x1="${from}" y1="${y}" x2="${to}" y2="${y}"/>${arrowHead(to, y, rightwards)}${label(`↳ ${arrow.label}`, ' seq-label-return')}`;
  }
}

function arrowHead(x: number, y: number, pointsRight: boolean): string {
  return `<path class="seq-head-arrow" d="M${x} ${y} l${pointsRight ? -8 : 8} -4 v8 z"/>`;
}

// Drawn by hand, as in the report: the same shapes as the Box, so a mail never reads as an event.
function participantIcon(shape: Shape, x: number, y: number): string {
  const stroke = (inner: string) => `<g class="seq-icon" transform="translate(${x},${y})" fill="none" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
  const fill = (inner: string) => `<g class="seq-icon seq-icon-fill" transform="translate(${x},${y})">${inner}</g>`;
  switch (shape) {
    case 'actor':
      return fill('<circle cx="0" cy="-4" r="3"/>') + stroke('<path d="M-5.5 6 c0 -4 2.5 -5.5 5.5 -5.5 c3 0 5.5 1.5 5.5 5.5"/>');
    case 'db':
      return stroke('<ellipse cx="0" cy="-4.5" rx="6" ry="2.2"/><path d="M-6 -4.5 v9 c0 1.2 2.7 2.2 6 2.2 s6 -1 6 -2.2 v-9"/><path d="M-6 0 c0 1.2 2.7 2.2 6 2.2 s6 -1 6 -2.2"/>');
    case 'api':
      return fill('<ellipse cx="0" cy="3" rx="8" ry="3.4"/><circle cx="-3" cy="-1" r="3.2"/><circle cx="3" cy="-2" r="4"/>');
    case 'mail':
      return stroke('<rect x="-7" y="-5" width="14" height="10" rx="1.6"/><path d="M-7 -4 L0 1 L7 -4"/>');
    case 'bus':
      return fill('<circle cx="0" cy="0" r="1.5"/>') + stroke('<path d="M-3 -3 a4.2 4.2 0 0 0 0 6"/><path d="M3 -3 a4.2 4.2 0 0 1 0 6"/>');
    case 'sut':
      return stroke('<rect x="-6.5" y="-6" width="13" height="5" rx="1.4"/><rect x="-6.5" y="1" width="13" height="5" rx="1.4"/>') + fill('<circle cx="-3.8" cy="-3.5" r="0.8"/><circle cx="-3.8" cy="3.5" r="0.8"/>');
    case 'dep':
      return stroke('<rect x="-5.5" y="-5.5" width="11" height="11" rx="2.2"/>');
  }
}

function renderBlock(block: DetailBlock): string {
  const heading = block.heading === undefined ? '' : `<div class="muted">${escapeHtml(block.heading)}</div>`;
  const text = block.text === undefined ? '' : `<pre>${escapeHtml(block.text)}</pre>`;
  const table =
    block.table === undefined
      ? ''
      : `<div class="seq-table"><table><tr>${block.table.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('')}</tr>${block.table.rows
          .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
          .join('')}</table></div>`;
  return heading + text + table;
}

function truncate(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}
