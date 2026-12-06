/**
 * The pages the front of the bench plays: each button produces one effect a check reads, some of them late, as a
 * page that waits for an answer does. The scenario without the effect opens the page and leaves its button alone.
 */
const SLOW_MS = 300;

const SHELF = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Shelf</title></head>
<body>
  <h1>Shelf</h1>
  <p data-testid="banner">Welcome to the shelf</p>
  <ul data-testid="shelf"></ul>
  <button type="button" id="show">Show the lamp</button>
  <button type="button" id="save">Save</button>
  <button type="button" id="dismiss">Dismiss the welcome</button>
  <button type="button" id="greet">Greet again</button>
  <button type="button" id="wait">Wait</button>
  <button type="button" id="remember">Remember the lamp</button>
  <button type="button" id="finish">Finish</button>
  <script>
    const later = (act) => setTimeout(act, ${SLOW_MS});
    document.getElementById('show').addEventListener('click', () => later(() => {
      const item = document.createElement('li');
      item.dataset.testid = 'shelf-item';
      item.textContent = 'Lamp';
      document.querySelector('[data-testid="shelf"]').append(item);
    }));
    document.getElementById('save').addEventListener('click', () => later(() => {
      const toast = document.createElement('p');
      toast.dataset.testid = 'toast';
      toast.setAttribute('role', 'status');
      toast.textContent = 'Saved';
      document.body.append(toast);
    }));
    document.getElementById('dismiss').addEventListener('click', () => later(() => document.querySelector('[data-testid="banner"]').remove()));
    document.getElementById('greet').addEventListener('click', () => later(() => { document.querySelector('[data-testid="banner"]').textContent = 'Welcome back'; }));
    document.getElementById('remember').addEventListener('click', () => later(() => localStorage.setItem('bench-choice', 'lamp')));
    document.getElementById('finish').addEventListener('click', () => later(() => { location.href = '/front/done'; }));
  </script>
</body>
</html>
`;

/** The shelf as a page that renders after a call, as a single-page application does: its welcome comes from the service. */
const LATE_SHELF = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Late shelf</title></head>
<body>
  <h1>Late shelf</h1>
  <button type="button" id="dismiss">Dismiss the welcome</button>
  <button type="button" id="greet">Greet again</button>
  <button type="button" id="wait">Wait</button>
  <script>
    const later = (act) => setTimeout(act, ${SLOW_MS});
    const banner = () => document.querySelector('[data-testid="banner"]');
    fetch('/front/welcome').then((response) => response.json()).then(({ text }) => {
      const welcome = document.createElement('p');
      welcome.dataset.testid = 'banner';
      welcome.textContent = text;
      document.body.prepend(welcome);
    });
    document.getElementById('dismiss').addEventListener('click', () => later(() => banner()?.remove()));
    document.getElementById('greet').addEventListener('click', () => later(() => { if (banner()) banner().textContent = 'Welcome back'; }));
  </script>
</body>
</html>
`;

const DONE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Done</title></head>
<body><h1>Done</h1></body>
</html>
`;

export const PAGES: Readonly<Record<string, string>> = { '/front/shelf': SHELF, '/front/late-shelf': LATE_SHELF, '/front/done': DONE };
