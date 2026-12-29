interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

// VS Code hands its API out once per page, a second call throws: the bridge asks for it once, for the whole page.
const editor = acquireVsCodeApi();

window.ideBridge = {
  post: (message) => editor.postMessage(message),
  onMessage: (listener) => window.addEventListener('message', (event) => listener(event.data)),
  restore: () => editor.getState() ?? undefined,
  remember: (state) => editor.setState(state),
};
