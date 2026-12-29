import type { LinkMessage } from '../messages/link-messages';

export function followCommandLinks(page: Document, post: (message: LinkMessage) => void): void {
  page.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest<HTMLElement>('[data-command]');
    if (!link) return;
    event.preventDefault();
    post({ type: 'command', index: Number(link.dataset.command) });
  });
}
