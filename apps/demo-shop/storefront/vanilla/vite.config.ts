import { defineConfig } from 'vite';

// The port is fixed so that the suite aims at :4321 without ambiguity, the twin of the Angular :4320.
// The common folder holds the stylesheet, the assets and the logic both implementations use.
// `--mode demo` answers the services in the browser (evol 093), on its own port so the suite never meets it.
export default defineConfig(({ mode }) => ({
  server: { port: mode === 'demo' ? 4331 : 4321, strictPort: true, host: '127.0.0.1', fs: { allow: ['..'] } },
  publicDir: '../common/public',
  appType: 'spa',
  define: { __DEMO_BACKEND__: JSON.stringify(mode === 'demo') },
}));
