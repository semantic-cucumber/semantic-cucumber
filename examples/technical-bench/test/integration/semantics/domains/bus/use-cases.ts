import { UseCases } from '@semantic-cucumber/cucumber';

import { calibrationRequested } from '../../events/calibrator';

export const recordReading = UseCases.create({
  description: 'Record a temperature reading, published in Avro',
  http: {
    route: { method: 'POST', path: '/readings' },
    access: 'authenticated',
    exec: (http, { sensor, celsius }: { sensor: string; celsius: number }) => http.call({ body: { sensor, celsius } }),
  },
});

export const calibrateSensor = UseCases.create({
  description: 'Apply a calibration to a sensor, received in Avro',
  message: calibrationRequested,
});
