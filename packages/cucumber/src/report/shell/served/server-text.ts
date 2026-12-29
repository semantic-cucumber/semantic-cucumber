import { serverRequest } from './server-request';

/** Opens a text of the server in a tab of its own: a link carries no right, so the page reads it, then shows it. */
export async function openServerText(address: string, show: (url: string) => void = (url) => void window.open(url, '_blank', 'noopener')): Promise<void> {
  const response = await serverRequest(address);
  if (!response.ok) return;
  show(URL.createObjectURL(new Blob([await response.text()], { type: 'text/plain;charset=utf-8' })));
}
