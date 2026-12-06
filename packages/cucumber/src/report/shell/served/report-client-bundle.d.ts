// Resolved at build time by build/report-client-text.ts: the components' browser scripts, bundled, as text.
declare module 'virtual:report-client-bundle' {
  const bundle: string;
  export default bundle;
}

declare module 'virtual:server-page-client-bundle' {
  const bundle: string;
  export default bundle;
}
