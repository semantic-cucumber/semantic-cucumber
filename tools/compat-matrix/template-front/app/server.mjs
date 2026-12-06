import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

// .mjs whatever the project's module system: the app is the subject, not one of the cell's axes.
const files = { '/': ['index.html', 'text/html'], '/desk.css': ['desk.css', 'text/css'] };

createServer(async (request, response) => {
  const file = files[new URL(request.url, 'http://localhost').pathname];
  if (file === undefined) return response.writeHead(404).end();
  const [name, type] = file;
  response.writeHead(200, { 'content-type': type }).end(await readFile(new URL(name, import.meta.url)));
}).listen(4720);
