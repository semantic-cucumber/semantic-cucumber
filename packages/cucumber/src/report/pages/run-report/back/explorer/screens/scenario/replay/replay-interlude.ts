const SVG = 'http://www.w3.org/2000/svg';

/** Says who signs in over the screen: a change of actor the page itself does not show. Taken away by the player. */
export function showInterlude(screen: HTMLElement, text: string): HTMLElement {
  const overlay = document.createElement('div');
  overlay.className = 'rp-event rp-sign-in';
  overlay.setAttribute('aria-hidden', 'true');
  const said = document.createElement('span');
  said.className = 'rp-event-name';
  said.textContent = text;
  overlay.append(personIcon(), said);
  screen.append(overlay);
  overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'forwards' });
  return overlay;
}

// Drawn as the envelope of an event received is, so that both announcements read alike.
function personIcon(): HTMLElement {
  const icon = document.createElement('span');
  icon.className = 'rp-event-icon';
  const drawing = document.createElementNS(SVG, 'svg');
  drawing.setAttribute('viewBox', '0 0 24 24');
  const head = document.createElementNS(SVG, 'circle');
  for (const [name, value] of [['cx', '12'], ['cy', '8'], ['r', '3.6']] as const) head.setAttribute(name, value);
  const shoulders = document.createElementNS(SVG, 'path');
  shoulders.setAttribute('d', 'M4.5 20c.8-4 3.8-6.2 7.5-6.2s6.7 2.2 7.5 6.2');
  drawing.append(head, shoulders);
  icon.append(drawing);
  return icon;
}
