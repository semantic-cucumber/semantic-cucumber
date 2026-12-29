import { PAGE_KEY_NAME } from './page-right';

/** The page a ticket goes through: it trades it for the key of the pages, then leads to the one asked for. */
export function openingPage(keyAddress: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>semantic-cucumber</title></head><body>${openingScript(keyAddress)}</body></html>`;
}

/**
 * Self-contained: nothing from outside its body. It leads only to a page of this server, whatever the address asks,
 * and `replace` leaves the ticket in no history.
 */
export function openingScript(keyAddress: string): string {
  return `<script>
(function(){
  var ticket = location.hash.slice(1);
  var asked = new URLSearchParams(location.search).get('to') || '/';
  var page = '/';
  try {
    var target = new URL(asked, location.origin);
    if (asked.charAt(0) === '/' && target.origin === location.origin) page = target.pathname + target.search + target.hash;
  } catch (malformed) {}
  if (page.slice(0, 2) === '//') page = '/';
  history.replaceState(null, '', location.pathname);
  function leave(){ location.replace(page); }
  fetch(${JSON.stringify(keyAddress)}, { method: 'POST', body: JSON.stringify({ ticket: ticket }) })
    .then(function(response){ return response.ok ? response.json() : null; })
    .then(function(answer){ if (answer) localStorage.setItem(${JSON.stringify(PAGE_KEY_NAME)}, answer.key); })
    .then(leave, leave);
})();
</script>`;
}
