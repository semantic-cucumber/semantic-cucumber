// The build (esbuild via tsup) inlines .css files as text; `tsc` needs this declaration to type their imports.
declare module '*.css' {
  const content: string;
  export default content;
}
