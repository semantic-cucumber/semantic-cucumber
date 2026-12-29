import { icon } from '../codicon';
import { element } from '../dom-element';
import { fly, landingOf, pulse, type Flight } from './flight';
import type { Preview, WalkSession } from './walk-session';

export function addedLines(before: Preview | undefined, after: Preview | undefined): Set<number> {
  const added = new Set<number>();
  if (before === undefined || after === undefined || before.file !== after.file) return added;
  const left = new Map<string, number>();
  for (const line of before.code.split('\n')) left.set(line, (left.get(line) ?? 0) + 1);
  after.code.split('\n').forEach((line, index) => {
    const remaining = left.get(line) ?? 0;
    if (remaining > 0) left.set(line, remaining - 1);
    else if (line.trim() !== '') added.add(index);
  });
  return added;
}

// An answer may bring an import along: the line to land on is the one that holds the answer.
function landingLine(lit: HTMLElement[], label: string): HTMLElement | undefined {
  return lit.find((node) => node.textContent?.includes(label)) ?? lit.find((node) => !/^\s*import\b/.test(node.textContent ?? '')) ?? lit[0];
}

function light(lit: HTMLElement[]): void {
  for (const node of lit) if (!node.classList.contains('pulse')) node.classList.add('added');
}

// The question below the preview is drawn after it: the line is measured once the whole page stands.
function landThenLight(leaving: Flight, lit: HTMLElement[]): void {
  requestAnimationFrame(async () => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = landingLine(lit, leaving.label)!;
    pulse(still ? landingOf(target, leaving.label) : await fly(leaving, target), target);
    light(lit);
  });
}

function drawCode(session: WalkSession, preview: Preview): HTMLElement[] {
  const added = addedLines(session.shown, preview);
  const lines = preview.code.split('\n').map((line) => element('span', { class: 'line' }, line));
  session.elements.code.replaceChildren(...lines);
  return lines.filter((_line, index) => added.has(index));
}

function drawWarnings(session: WalkSession): void {
  const { preview } = session.elements;
  preview.querySelector('.warnings')?.remove();
  const warnings = session.state.warnings;
  if (warnings) preview.insertBefore(element('div', { class: 'warnings' }, ...warnings.map((warning) => element('p', {}, icon('warning'), warning))), preview.firstChild);
}

// While a value is typed, the preview follows it without lighting each keystroke.
export function drawPreview(session: WalkSession, typing = false): void {
  const preview = session.state.preview;
  session.elements.preview.hidden = preview === undefined;
  if (preview === undefined) {
    session.shown = undefined;
    return;
  }
  session.elements.previewTitle.textContent = preview.title;
  session.elements.file.textContent = preview.file;
  const lit = drawCode(session, preview);
  const leaving = session.flight;
  session.flight = undefined;
  if (leaving !== undefined && lit.length > 0) landThenLight(leaving, lit);
  else if (!typing) light(lit);
  session.shown = preview;
  drawWarnings(session);
}
