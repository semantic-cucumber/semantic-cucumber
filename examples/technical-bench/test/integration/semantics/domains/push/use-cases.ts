import { UseCases } from '@semantic-cucumber/cucumber';

export const raiseAlert = UseCases.create({
  description: 'Raise an alert, pushed on the live channel',
  http: {
    route: { method: 'POST', path: '/alerts' },
    access: 'authenticated',
    exec: (http, { text }: { text: string }) => http.call({ body: { text } }),
  },
});

export const cutLiveChannel = UseCases.create({
  description: 'Have the service cut its live channel',
  http: {
    route: { method: 'POST', path: '/live/cut' },
    access: 'authenticated',
    exec: (http) => http.call(),
  },
});
