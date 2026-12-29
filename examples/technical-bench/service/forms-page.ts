// Form controls in the shapes real fronts give them: custom ARIA widgets, component-library markup, native controls
// without the attributes a textbook adds. Each screen is one route under /forms.

const HEAD = (title: string) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>
  [role="radio"], [role="switch"] { display: inline-block; padding: 4px 8px; border: 1px solid #888; cursor: pointer; }
  [aria-checked="true"] { background: #cde; }
  .btn-check { position: absolute; clip: rect(0, 0, 0, 0); pointer-events: none; }
  .toggle-input { position: absolute; opacity: 0; width: 0; height: 0; }
  .toggle, .btn, .star, .track { display: inline-block; padding: 4px 8px; border: 1px solid #888; cursor: pointer; }
</style></head><body><main>`;
const TAIL = '</main></body></html>';

export const RADIOS_PAGE = `${HEAD('Radios bench')}
  <h1>Radios</h1>
  <div role="radiogroup" aria-label="Size" id="size">
    <div role="radio" aria-checked="false" tabindex="0">Small</div>
    <div role="radio" aria-checked="false" tabindex="-1">Medium</div>
    <div role="radio" aria-checked="false" tabindex="-1">Large</div>
  </div>

  <div role="radiogroup" aria-labelledby="speed-title" class="btn-group">
    <span id="speed-title">Speed</span>
    <input type="radio" class="btn-check" name="speed" id="speed-slow" value="slow" autocomplete="off">
    <label class="btn" for="speed-slow">Slow</label>
    <input type="radio" class="btn-check" name="speed" id="speed-fast" value="fast" autocomplete="off">
    <label class="btn" for="speed-fast">Fast</label>
  </div>

  <div role="radiogroup" aria-label="Rating" id="rating" class="stars">
    <input type="radio" class="btn-check" name="rating" value="1" aria-label="1 star"><span class="star" data-value="1">★</span>
    <input type="radio" class="btn-check" name="rating" value="2" aria-label="2 stars"><span class="star" data-value="2">★</span>
    <input type="radio" class="btn-check" name="rating" value="3" aria-label="3 stars"><span class="star" data-value="3">★</span>
  </div>

  <div role="radiogroup" aria-label="Mood" id="mood" class="stars">
    <input type="radio" class="btn-check" name="mood" value="1" aria-label="1 star"><span class="star" data-value="1">★</span>
    <input type="radio" class="btn-check" name="mood" value="2" aria-label="2 stars"><span class="star" data-value="2">★</span>
  </div>

  <fieldset>
    <legend>Colour</legend>
    <label><input type="radio" name="colour"> Red</label>
    <label><input type="radio" name="colour"> Blue</label>
  </fieldset>

  <div role="radiogroup" aria-label="Plan">
    <label><input type="radio" name="plan" value="basic"> Basic</label>
    <label><input type="radio" name="plan" value="pro" disabled> Pro</label>
  </div>

  <fieldset role="radiogroup" disabled>
    <legend>Region</legend>
    <label><input type="radio" name="region" value="north"> North</label>
    <label><input type="radio" name="region" value="south"> South</label>
  </fieldset>

  <dialog open aria-label="Shipping options">
    <div role="radiogroup">
      <label><input type="radio" name="shipping" value="air"> Air</label>
      <label><input type="radio" name="shipping" value="sea"> Sea</label>
    </div>
  </dialog>
<script>
  for (const group of document.querySelectorAll('.stars')) {
    group.addEventListener('click', (event) => {
      const star = event.target.closest('.star');
      if (star !== null) group.querySelector('input[value="' + star.dataset.value + '"]').checked = true;
    });
  }
  for (const group of document.querySelectorAll('#size')) {
    group.addEventListener('click', (event) => {
      const radio = event.target.closest('[role="radio"]');
      if (radio === null) return;
      for (const other of group.querySelectorAll('[role="radio"]')) {
        other.setAttribute('aria-checked', String(other === radio));
        other.tabIndex = other === radio ? 0 : -1;
      }
    });
  }
</script>
${TAIL}`;

export const LISTS_PAGE = `${HEAD('Lists bench')}
  <label for="toppings">Toppings</label>
  <select id="toppings" multiple>
    <option value="cheese">Cheese</option>
    <option value="ham" selected>Ham</option>
    <option value="olives" selected>Olives</option>
    <option value="basil">Basil</option>
  </select>
  <label for="delivery">Delivery</label>
  <select id="delivery">
    <option value="standard">Standard</option>
    <option value="express">Express</option>
  </select>
${TAIL}`;

export const STATES_PAGE = `${HEAD('States bench')}
  <h1>States</h1>
  <button disabled>Send</button>
  <button aria-disabled="true">Publish</button>
  <button disabled="false">Reset</button>
  <a href="/forms/states" aria-disabled="true">Export</a>
  <div role="button" tabindex="0" disabled>Archive</div>
  <fieldset disabled>
    <legend><button type="button">Help</button></legend>
    <button type="button">Apply</button>
  </fieldset>
  <fieldset>
    <legend>Outer</legend>
    <fieldset disabled>
      <legend>Inner</legend>
      <label>Code <input name="code"></label>
    </fieldset>
  </fieldset>
  <div role="toolbar" aria-label="Locked tools" aria-disabled="true">
    <button type="button">Rename</button>
    <div role="group" aria-label="Unlocked" aria-disabled="false"><button type="button">Duplicate</button></div>
  </div>
  <div role="group" aria-label="Sharing" aria-disabled="TRUE">
    <button type="button">Share</button>
  </div>
${TAIL}`;

// The form posts the password as a real sign-in does. With ?locked=1 the password field is disabled at once.
export const SIGN_IN_PAGE = `${HEAD('Sign-in bench')}
  <h1>Sign in</h1>
  <form>
    <label for="user">User name</label>
    <input id="user" autocomplete="username">
    <label for="secret">Password</label>
    <input id="secret" type="password" autocomplete="current-password">
    <button type="button" id="eye" aria-label="Show password" aria-pressed="false">&#128065;</button>
    <button type="submit">Sign in</button>
  </form>
  <p data-testid="greeting"></p>
<script>
  const secret = document.getElementById('secret');
  if (new URLSearchParams(location.search).get('locked') === '1') secret.disabled = true;
  document.getElementById('eye').addEventListener('click', (event) => {
    const shown = secret.type === 'password';
    secret.type = shown ? 'text' : 'password';
    event.currentTarget.setAttribute('aria-pressed', String(shown));
  });
  document.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const response = await fetch('/forms/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user: document.getElementById('user').value, password: secret.value }),
    });
    const body = await response.json();
    document.querySelector('[data-testid="greeting"]').textContent = 'Welcome ' + body.user;
  });
</script>
${TAIL}`;

export const BOXES_PAGE = `${HEAD('Boxes bench')}
  <h1>Boxes</h1>
  <label><input type="checkbox"> Newsletter</label>
  <label><input type="checkbox" checked> Remember me</label>
  <span id="dark-label">Dark mode</span>
  <div role="switch" aria-checked="false" aria-labelledby="dark-label" tabindex="0" id="dark"></div>
  <span id="sound-label">Sound</span>
  <div role="switch" aria-checked="true" aria-labelledby="sound-label" tabindex="0" id="sound"></div>
  <input type="checkbox" id="terms" class="toggle-input">
  <label for="terms" class="toggle">Accept the terms</label>
  <input type="checkbox" id="alerts" class="toggle-input" aria-label="Alerts"><span class="track" id="alerts-track">◯</span>
  <input type="checkbox" id="digest" class="toggle-input" aria-label="Digest" checked><span class="track" id="digest-track">◯</span>
<script>
  for (const box of document.querySelectorAll('[role="switch"]')) {
    const toggle = () => box.setAttribute('aria-checked', String(box.getAttribute('aria-checked') !== 'true'));
    box.addEventListener('click', toggle);
    box.addEventListener('keydown', (event) => { if (event.key === ' ') { event.preventDefault(); toggle(); } });
  }
  for (const track of document.querySelectorAll('.track')) {
    track.addEventListener('click', () => { const box = track.previousElementSibling; box.checked = !box.checked; });
  }
</script>
${TAIL}`;

export const FIELDS_PAGE = `${HEAD('Fields bench')}
  <h1>Fields</h1>
  <form novalidate id="address">
    <span id="city-label">City</span>
    <input aria-labelledby="city-label" aria-errormessage="city-error" id="city">
    <p id="city-error" hidden></p>

    <label for="reference">Reference</label>
    <input id="reference" aria-describedby="reference-hint reference-error">
    <p id="reference-hint">Six letters</p>
    <p id="reference-error"></p>

    <button type="submit">Validate</button>
  </form>
  <form id="pin">
    <label>Pin <input name="pin" required pattern="[0-9]{4}"></label>
    <button type="button">Next</button>
  </form>
<script>
  const city = document.getElementById('city');
  const cityError = document.getElementById('city-error');
  const reference = document.getElementById('reference');
  const referenceError = document.getElementById('reference-error');
  document.getElementById('address').addEventListener('submit', (event) => {
    event.preventDefault();
    const noCity = city.value.trim() === '';
    city.setAttribute('aria-invalid', String(noCity));
    cityError.textContent = noCity ? 'Enter a city' : '';
    cityError.hidden = !noCity;
    const shortReference = reference.value.trim().length < 6;
    reference.setAttribute('aria-invalid', String(shortReference));
    referenceError.textContent = shortReference ? 'Too short' : '';
  });
</script>
${TAIL}`;

export const REMOVALS_PAGE = `${HEAD('Removals bench')}
  <h1>Removals</h1>
  <table>
    <tbody>
      <tr><td>One</td><td><button type="button" disabled>Remove</button></td></tr>
      <tr><td>Two</td><td><button type="button" disabled>Remove</button></td></tr>
      <tr><td>Three</td><td><button type="button">Remove</button></td></tr>
    </tbody>
  </table>
${TAIL}`;

// A list of the same shape as the gallery of the board (service/board-app.ts), on another page: a button on each row.
export const WISHLIST_PAGE = `${HEAD('Wishlist bench')}
  <h1>Wishlist</h1>
  <ul>
    <li>Lamp <button type="button">Remove</button></li>
    <li>Chair <button type="button">Remove</button></li>
    <li>Rug <button type="button">Remove</button></li>
  </ul>
${TAIL}`;

// A list whose rows show the command their state allows: « Cancel » or « Follow », at the same place of the row.
export const ORDERS_PAGE = `${HEAD('Orders bench')}
  <h1>Orders</h1>
  <section class="orders">
    <article class="order"><p>O-1</p><div class="order-actions"><button type="button" data-testid="cancel-order">Cancel</button></div></article>
    <article class="order"><p>O-2</p><div class="order-actions"><button type="button" data-testid="follow-order">Follow</button></div></article>
    <article class="order"><p>O-3</p><div class="order-actions"><button type="button" data-testid="cancel-order">Cancel</button></div></article>
  </section>
${TAIL}`;
