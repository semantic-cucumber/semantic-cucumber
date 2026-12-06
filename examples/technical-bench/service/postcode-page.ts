// The field is marked invalid, and its message shown below it, but nothing in the page links the two: neither
// aria-errormessage nor aria-describedby. Only a page that declares where the message is can read it.
export const POSTCODE_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Postcode bench</title></head><body>
<main>
  <form novalidate>
    <label for="postcode">Postcode</label>
    <input id="postcode" inputmode="numeric">
    <button type="submit">Check</button>
    <p data-testid="postcode-error" hidden></p>
  </form>
</main>
<script>
  const field = document.getElementById('postcode');
  const error = document.querySelector('[data-testid="postcode-error"]');
  document.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const refused = !/^[0-9]{5}$/.test(field.value.trim());
    field.setAttribute('aria-invalid', String(refused));
    error.textContent = refused ? 'Enter a five-digit postcode' : '';
    error.hidden = !refused;
  });
</script>
</body></html>`;
