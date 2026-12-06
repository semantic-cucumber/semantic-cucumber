import { SERVED_BY_SERVER } from './served-page';
import { embedJsonInScript } from '../../../support/script-json';

/**
 * What makes an open tab follow the one server: it says every few seconds which page it shows,
 * while visible; it reloads when the server comes back after an absence or changes hands, and — `followRuns` —
 * when its project has a new trace. A server without presence, an older one, is let be.
 *
 * Self-contained, for the pages that inline it: nothing from outside its body.
 */
export function presenceScript(waiting: string, followRuns: boolean): string {
  const text = embedJsonInScript(waiting);
  return `<script>
(function(){
  if (!${SERVED_BY_SERVER}) return;
  var pid = null, stamp = null, down = false, timer = null, banner = null;
  function waitingBanner(){
    if (banner) return;
    banner = document.createElement('div');
    banner.id = 'presenceBanner';
    banner.setAttribute('role', 'status');
    banner.textContent = ${text};
    banner.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9999;padding:.5rem .95rem;border-radius:999px;background:#20302a;color:#fff;font:13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25)';
    document.body.appendChild(banner);
  }
  function later(){ clearTimeout(timer); timer = setTimeout(beat, down ? 2000 : 5000); }
  function beat(){
    if (document.hidden) return;
    fetch('/__semantic-cucumber/presence', { method: 'POST', body: JSON.stringify({ path: location.pathname }) })
      .then(function(response){ if (!response.ok) throw response.status === 404 ? 'none' : 'down'; return response.json(); })
      .then(function(answer){
        if (down || (pid !== null && answer.pid !== pid) || (${followRuns} && stamp !== null && answer.stamp !== stamp)) { location.reload(); return; }
        pid = answer.pid; stamp = answer.stamp; later();
      }, function(reason){
        if (reason === 'none' && !down) return;
        down = true; waitingBanner(); later();
      });
  }
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) { clearTimeout(timer); beat(); } });
  beat();
})();
</script>`;
}
