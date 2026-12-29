export const SCREEN_GESTURES = [
  'navigate',
  'open',
  'click',
  'fill',
  'press',
  'check',
  'uncheck',
  'hover',
  'focus',
  'waitFor',
  'clear',
  'dragTo',
  'choose',
  'confirm',
  'dismiss',
  'expand',
  'collapse',
] as const;

export type ScreenGesture = (typeof SCREEN_GESTURES)[number];
