import ARRANGE_STYLE from './arrange/arrange.css';

export const RAIL_HEAD_HEIGHT = '3.3rem';
export const RAIL_WIDTH = '17rem';

/**
 * The rail's look on its own, its palette carried by the rail itself: the server's home and a report it serves draw
 * the same rail, whatever their own page defines.
 */
export const RAIL_STYLE = `
  .rail {
    --bg: #faf7ef; --panel: #fffcf6; --ink: #283b2b; --muted: #686c5c; --line: #d9dbc9; --soft: #e9ecd9;
    --green: #4b6337; --action: #e7ebd5; --danger: #b23c3c; --warn: #8b481b; --code-bg: #f3efe3; --on-mark: #fff;
    --sans: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    --serif: Georgia, "Times New Roman", serif; --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-family: var(--sans); font-size: 16px; line-height: normal; }
  .rail, .rail * { box-sizing: border-box; }
  .rail { --rail-ink: var(--bg); --rail-muted: color-mix(in srgb, var(--bg) 62%, var(--ink)); --rail-line: color-mix(in srgb, var(--bg) 14%, var(--ink));
    position: sticky; top: 0; height: 100vh; overflow-y: auto; background: var(--ink); color: var(--rail-ink); padding: 0;
    display: flex; flex-direction: column; }
  /* What acts on the projects stays at the foot of the rail however long their list: it is no project to scroll to. */
  .rail-foot { position: sticky; bottom: 0; margin-top: auto; padding-bottom: 1.2rem; background: var(--ink); border-top: 1px solid var(--rail-line); }
  .rail-lang { position: relative; padding: 1rem 1.3rem 0; display: flex; justify-content: center; }
  .rail-lang[hidden] { display: none; }
  .locale-flag { width: 20px; height: 14px; flex: none; overflow: hidden; box-shadow: 0 0 0 1px color-mix(in srgb, var(--ink) 15%, transparent); display: block; }
  .locale-flag-code { width: auto; padding: 0 .25rem; font-size: .62rem; font-weight: 700; line-height: 14px; color: var(--muted); background: var(--soft); }
  .lang-button { display: inline-flex; align-items: center; gap: .55rem; border: 1px solid var(--rail-line); background: none; color: var(--rail-ink); font: 600 .78rem var(--sans); padding: .4rem .65rem; cursor: pointer; }
  .lang-button:hover, .lang-button[aria-expanded="true"] { border-color: var(--rail-muted); }
  .lang-caret { width: .45rem; height: .45rem; border-right: 1.5px solid var(--rail-muted); border-bottom: 1.5px solid var(--rail-muted); transform: rotate(-135deg) translate(-1px, -1px); margin-left: .15rem; }
  .lang-menu { position: absolute; bottom: calc(100% + .35rem); left: 50%; transform: translateX(-50%); min-width: 12rem; margin: 0; padding: .35rem; list-style: none; background: var(--panel); color: var(--ink); border: 1px solid var(--line); box-shadow: 0 8px 24px color-mix(in srgb, var(--ink) 25%, transparent); z-index: 5; }
  .lang-menu[hidden] { display: none; }
  .lang-option { display: flex; align-items: center; gap: .55rem; padding: .45rem .6rem; font-size: .88rem; cursor: pointer; }
  .lang-option:hover, .lang-option:focus-visible { background: var(--soft); outline: none; }
  .lang-option.on { color: var(--green); font-weight: 600; cursor: default; }
  .lang-option.busy { opacity: .5; }
  .lang-check { margin-left: auto; width: 12px; height: 12px; fill: none; stroke: var(--green); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; visibility: hidden; }
  .lang-option.on .lang-check { visibility: visible; }
  .lang-button .settings-gear { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .settings-panel { min-width: 15rem; text-align: left; }
  .settings-languages { list-style: none; margin: 0; padding: 0; }
  .settings-label { font-size: .66rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin: .45rem .6rem .25rem; }
  .settings-row { display: flex; gap: .4rem; padding: 0 .6rem; }
  .settings-row input { width: 6.5rem; font: inherit; font-size: .85rem; padding: .25rem .45rem; border: 1px solid var(--line); background: var(--bg); color: var(--ink); }
  .settings-row button { font: 600 .8rem var(--sans); padding: .25rem .7rem; border: 1px solid var(--green); color: var(--bg); background: var(--green); cursor: pointer; }
  .settings-note { margin: .45rem .6rem 0; font-size: .76rem; color: var(--muted); }
  .settings-note.bad { color: var(--danger); }
  .settings-file { margin: .6rem .6rem .1rem; padding-top: .5rem; border-top: 1px solid var(--line); font-size: .72rem; color: var(--muted); word-break: break-all; }
  /* As high as the bar of a report beside it: the line under the brand goes on under the bar. */
  .rail-brand { display: flex; flex: none; align-items: center; gap: .6rem; height: ${RAIL_HEAD_HEIGHT}; padding: 0 1.3rem; color: var(--rail-ink); text-decoration: none; font-size: .68rem; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; view-transition-name: rail-brand; }
  .rail-brand .logo { height: 28px; width: auto; }
  .rail-brand:hover { color: var(--rail-muted); }
  .rail h2 { margin: 0; font-family: var(--sans); padding: .9rem 1.3rem .5rem; border-top: 1px solid var(--rail-line); font-size: .66rem; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: var(--rail-muted); }
  .rail-list { list-style: none; margin: 0; padding: 0; }
  .rail-list li { position: relative; }
  .rail-app { border-top: 1px solid var(--rail-line); padding: .3rem 0 .5rem; }
  .rail-app-head { display: flex; align-items: center; gap: .45rem; padding: .55rem 1.3rem .35rem .75rem; }
  .rail-fold { flex: none; width: 1.1rem; height: 1.1rem; border: 0; background: none; padding: 0; cursor: pointer; display: grid; place-items: center; }
  .rail-fold::before { content: ''; width: .4rem; height: .4rem; border-right: 1.5px solid var(--rail-muted); border-bottom: 1.5px solid var(--rail-muted); transform: rotate(45deg) translate(-1px, -1px); transition: transform .15s; }
  .rail-app.closed .rail-fold::before { transform: rotate(-45deg); }
  .rail-fold:hover::before { border-color: var(--rail-ink); }
  .rail-app.closed .rail-list { display: none; }
  .rail-app-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .68rem; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: var(--rail-ink); text-decoration: none; }
  .rail-app-name:hover { text-decoration: underline; }
  .rail-app-head.shown { background: color-mix(in srgb, var(--bg) 16%, var(--ink)); }
  .rail-app-count { flex: none; font-size: .68rem; color: var(--rail-muted); }
  .rail h2 + .rail-app { border-top: 0; }
  .rail-app .rail-project { padding-left: 2.2rem; }
  .rail-hint { margin: .7rem 1.3rem 0; font-size: .74rem; line-height: 1.45; color: var(--rail-muted); overflow-wrap: anywhere; }
  .rail-hint-go, .rail-hint-no { border: 0; background: none; padding: 0; color: var(--rail-ink); font: 600 .74rem var(--sans); text-decoration: underline; cursor: pointer; }
  .rail-hint-no { font-weight: 400; color: var(--rail-muted); }
  .rail-project { position: relative; display: flex; align-items: center; gap: .75rem; padding: .6rem 1.3rem; color: var(--rail-ink); text-decoration: none; }
  a.rail-project:hover { background: color-mix(in srgb, var(--bg) 7%, var(--ink)); }
  .rail-project.disabled { opacity: .5; }
  /* The current project's ground is one element, named for the transition: it slides from the old place to the new. */
  .rail-current { position: absolute; inset: 0; background: color-mix(in srgb, var(--bg) 16%, var(--ink)); view-transition-name: rail-current; }
  .rail-project > :not(.rail-current) { position: relative; }
  .rail-project.current .rail-name { font-weight: 700; }
  .rail-text { display: flex; flex-direction: column; min-width: 0; }
  .rail-name { font-size: .9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rail-run { font-size: .72rem; color: var(--rail-muted); white-space: nowrap; }
  /* A run going on in a project left for another: a beating dot where its last run date stood. */
  .rail-run.running { color: var(--rail-ink); }
  .rail-run.running::before { content: ''; display: inline-block; width: .45rem; height: .45rem; margin-right: .35rem; border-radius: 50%; background: var(--action); animation: beat 1.2s ease-in-out infinite; }
  @keyframes beat { 50% { opacity: .25; } }
  /* Two letters on the project's own hue: a switch shows before a name is read. */
  .rail-mark { position: relative; display: inline-grid; flex: none; }
  .rail-front { position: absolute; right: -.35rem; bottom: -.3rem; width: .95rem; height: .95rem; padding: .08rem; background: var(--ink); fill: none; stroke: var(--rail-ink); stroke-width: 1.4; border-radius: 2px; }
  .mark { --hue: 140; display: inline-grid; place-items: center; flex: none; width: 2rem; height: 2rem; background: oklch(47% .075 var(--hue)); color: var(--on-mark); font-size: .7rem; font-weight: 700; letter-spacing: .04em; }
  .mark-large { width: 3.4rem; height: 3.4rem; font-size: 1.15rem; }
  @media (max-width: 760px) {
    .rail { position: static; height: auto; padding: 1rem 0 .4rem; }
    .rail-foot { display: contents; }
    .rail-lang { margin-top: 0; padding: .6rem 1rem 0; order: 1; }
    .rail-brand { height: auto; padding-bottom: .8rem; }
    .rail h2, .rail-app-head { display: none; }
    .rail-projects { display: flex; overflow-x: auto; }
    .rail-app { border-top: 0; padding: 0; }
    .rail-app.closed .rail-list { display: flex; }
    .rail-list { display: flex; overflow-x: auto; border-top: 1px solid var(--rail-line); }
    .rail-project { padding: .6rem 1rem; }
    .rail-run, .rail-clones { display: none; }
    .mark-large { width: 2.6rem; height: 2.6rem; font-size: .95rem; }
  }
  .rail-list > li { display: flex; flex-wrap: wrap; align-items: center; }
  .rail-list > li > .rail-project { flex: 1; min-width: 0; }
  /* Under the name of their project, past its mark. */
  .rail-clones { flex: 0 0 100%; list-style: none; margin: 0; padding: 0 0 .4rem; }
  .rail-clone { display: flex; align-items: baseline; gap: .6rem; padding: .3rem 1.3rem .3rem 4.05rem; color: var(--rail-ink); text-decoration: none; }
  .rail-app .rail-clone { padding-left: 4.95rem; }
  a.rail-clone:hover { background: color-mix(in srgb, var(--bg) 7%, var(--ink)); }
  .rail-clone.disabled { opacity: .5; }
  .rail-clone.current .rail-where { font-weight: 700; color: var(--rail-ink); }
  .rail-where { font-size: .7rem; color: var(--rail-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* The menu button, at the right of the rail's head: the brand leaves it room. */
  .rail-brand { padding-right: 3rem; }
  .rail-menu { position: absolute; top: calc((${RAIL_HEAD_HEIGHT} - 1.8rem) / 2); right: .7rem; width: 1.8rem; height: 1.8rem; display: grid; place-items: center;
    border: 1px solid var(--rail-line); background: none; color: var(--rail-muted); cursor: pointer; view-transition-name: rail-menu; }
  .rail-menu:hover { color: var(--rail-ink); border-color: var(--rail-muted); }
  .rail-menu svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; }
  /* Hidden, the rail keeps its head alone, lying on the page's bar at the top left; the page takes the width. */
  @media (min-width: 761px) {
    .rail[data-rail="hidden"] { position: fixed; top: 0; bottom: auto; left: 0; width: ${RAIL_WIDTH}; height: ${RAIL_HEAD_HEIGHT}; overflow: hidden; z-index: 60; view-transition-name: none; }
    .rail[data-rail="hidden"] > :not(.rail-brand, .rail-menu) { display: none; }
    .shell:has(> .rail[data-rail="hidden"]) { grid-template-columns: minmax(0, 1fr); }
    .shell:has(> .rail[data-rail="hidden"]) .frame-bar { padding-left: calc(${RAIL_WIDTH} + 1.5rem); }
  }
  @media (max-width: 760px) { .rail-menu { display: none; } .rail-brand { padding-right: 1.3rem; } }
  /* From one page to the next, or at its menu button, the rail shown is one piece that slides out by the left edge and
     back in; its head, named apart, stays put. */
  .rail[data-rail="shown"] { view-transition-name: rail; }
  @view-transition { navigation: auto; }
  ::view-transition-old(rail):only-child { animation: rail-out .24s cubic-bezier(.4, 0, 1, 1) both; }
  ::view-transition-new(rail):only-child { animation: rail-in .3s cubic-bezier(.2, .7, .2, 1) both; }
  @keyframes rail-out { to { transform: translateX(-100%); } }
  @keyframes rail-in { from { transform: translateX(-100%); } }
  @media (prefers-reduced-motion: reduce) { ::view-transition-old(rail), ::view-transition-new(rail) { animation: none; } }
${ARRANGE_STYLE}`;
