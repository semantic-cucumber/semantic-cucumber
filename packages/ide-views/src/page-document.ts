import { escapeHtml } from './escape-html';
import type { PageHost } from './page-host';

export interface PageContent {
  readonly sheets: readonly string[];
  readonly body: string;
  readonly texts?: object;
  readonly script?: string;
  readonly icons?: boolean;
}

export function pageDocument(host: PageHost, content: PageContent): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${securityPolicy(host, content)}">
${content.icons === true ? `<link rel="stylesheet" href="${escapeHtml(host.codiconsHref)}">\n` : ''}<style>${embedded('style', host.theme)}</style>
<style>
${content.sheets.join('')}</style>
</head>
<body${textsAttribute(content.texts)}>
${content.body}
${content.script === undefined ? '' : scripts(host, content.script)}</body>
</html>`;
}

function scripts(host: PageHost, script: string): string {
  return `<script nonce="${host.nonce}">${embedded('script', host.bridgeScript)}</script>\n<script nonce="${host.nonce}">${script}</script>\n`;
}

function securityPolicy(host: PageHost, content: PageContent): string {
  const styles = content.icons === true ? `font-src ${host.resourceOrigin}; style-src ${host.resourceOrigin} 'unsafe-inline';` : "style-src 'unsafe-inline';";
  const scripts = content.script === undefined ? '' : ` script-src 'nonce-${host.nonce}';`;
  return `default-src 'none'; ${styles}${scripts}`;
}

function textsAttribute(texts: object | undefined): string {
  return texts === undefined ? '' : ` data-texts="${escapeHtml(JSON.stringify(texts))}"`;
}

function embedded(tag: 'script' | 'style', text: string): string {
  if (text.toLowerCase().includes(`</${tag}`)) throw new Error(`What the IDE gives the page holds "</${tag}": it would close the tag it is written in.`);
  return text;
}
