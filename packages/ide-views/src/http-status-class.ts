export function httpStatusClass(code: string): string {
  return /^[23]/.test(code) ? 'ok' : /^4/.test(code) ? 'client' : 'ko';
}

