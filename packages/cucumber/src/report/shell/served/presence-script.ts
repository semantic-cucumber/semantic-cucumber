import { PAGE_KEY_NAME, pageProofText, RIGHT_HEADER } from './page-right';
import { SERVED_BY_SERVER } from './served-page';
import { embedJsonInScript } from '../../../support/script-json';

export interface PresenceWords {
  readonly waiting: string;
  /** The page is behind, and cannot tell that this server is the one that opened it. */
  readonly reopen: string;
}

/**
 * What makes an open tab follow the one server: it says every few seconds which page it shows,
 * while visible; it reloads when the server comes back after an absence or changes hands, and — `followRuns` —
 * when its project has a new trace. It reloads only for the server that gave it its key: a program that took the port of
 * a stopped server would otherwise get to run its own page at this address. A server without presence is let be.
 *
 * Self-contained, for the pages that inline it: nothing from outside its body.
 */
export function presenceScript(words: PresenceWords, followRuns: boolean): string {
  const text = embedJsonInScript(words);
  return `<script>
(function(){
  if (!${SERVED_BY_SERVER}) return;
  var words = ${text};
  var pid = null, stamp = null, down = false, behind = false, timer = null, banner = null;
  function say(text){
    if (banner) { banner.textContent = text; return; }
    banner = document.createElement('div');
    banner.id = 'presenceBanner';
    banner.setAttribute('role', 'status');
    banner.textContent = text;
    banner.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9999;padding:.5rem .95rem;border-radius:999px;background:#20302a;color:#fff;font:13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25)';
    document.body.appendChild(banner);
  }
  function later(){ clearTimeout(timer); timer = setTimeout(beat, down ? 2000 : 5000); }
  function pageKey(){
    try { return localStorage.getItem(${JSON.stringify(PAGE_KEY_NAME)}); } catch (unavailable) { return null; }
  }
  function right(){ var key = pageKey(); return key === null ? {} : { ${JSON.stringify(RIGHT_HEADER)}: key }; }
  function hexadecimal(bytes){ return Array.from(new Uint8Array(bytes), function(byte){ return byte.toString(16).padStart(2, '0'); }).join(''); }
  function signed(key, text){
    var encoder = new TextEncoder(), how = { name: 'HMAC', hash: 'SHA-256' };
    return crypto.subtle.importKey('raw', encoder.encode(key), how, false, ['sign'])
      .then(function(imported){ return crypto.subtle.sign('HMAC', imported, encoder.encode(text)); }).then(hexadecimal);
  }
  function provesItself(){
    var key = pageKey();
    if (key === null || !crypto.subtle) return Promise.resolve(false);
    var challenge = hexadecimal(crypto.getRandomValues(new Uint8Array(16)));
    return fetch('/__semantic-cucumber/page-proof/' + challenge)
      .then(function(response){ return response.json(); })
      .then(function(answer){ return signed(key, ${JSON.stringify(pageProofText(''))} + challenge).then(function(expected){ return expected === answer.proof; }); })
      .catch(function(){ return false; });
  }
  function beat(){
    if (document.hidden) return;
    fetch('/__semantic-cucumber/presence', { method: 'POST', headers: right(), body: JSON.stringify({ path: location.pathname }) })
      .then(function(response){ if (!response.ok) throw response.status === 404 ? 'none' : 'down'; return response.json(); })
      .then(function(answer){
        behind = behind || down || (pid !== null && answer.pid !== pid) || (${followRuns} && stamp !== null && answer.stamp !== stamp);
        down = false; pid = answer.pid; stamp = answer.stamp;
        if (!behind) { later(); return; }
        provesItself().then(function(proven){ if (proven) { location.reload(); return; } say(words.reopen); later(); });
      }, function(reason){
        if (reason === 'none' && !down) return;
        down = true; say(words.waiting); later();
      });
  }
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) { clearTimeout(timer); beat(); } });
  beat();
})();
</script>`;
}
