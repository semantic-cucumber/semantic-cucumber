import { Then, When, within, type MessageDelivery } from '@semantic-cucumber/cucumber';

import { recordReading } from '../semantics/domains/bus/use-cases';
import { auditRequested } from '../semantics/messages/auditor';
import { calibrationRequested } from '../semantics/messages/calibrator';
import { auditEvents } from '../semantics/domains/bus/views/audits.bus';
import { readingEvents } from '../semantics/domains/bus/views/readings.bus';

When.ActorPerforms('{actor} records {celsius:float} degrees from the sensor {sensor:string}', ({ actor, celsius, sensor }) =>
  actor.performs(recordReading, { sensor, celsius }),
);

// The service publishes before answering, but the suite's consumer receives the message a little later.
Then.Fact('the service publishes a reading of {celsius:float} degrees from {sensor:string} under the schema {schemaId:int}')
  .sent(readingEvents.topics.readings, within('10s'), (published, { celsius, sensor, schemaId }) =>
    published.should.contain({ sensor, celsius, schemaId }),
  );

Then.Fact('that reading is keyed by {sensor:string}, with the header {name:string} set to {value:string}')
  .sent(readingEvents.topics.readings, within('10s'), (published, { sensor, name, value }) =>
    published.should.contain({ sensor, key: sensor, headers: { [name]: value } }),
  );

When.MessageReceived(
  'the sensor {sensor:string} is calibrated by {first:float} then by {second:float}',
  async (incoming: MessageDelivery, { sensor, first, second }) => {
    await incoming.deliver(calibrationRequested, { sensor, offset: first });
    await incoming.deliver(calibrationRequested, { sensor, offset: second });
  },
);

Then.Fact('the service applies {first:float} then {second:float} to {sensor:string}, both read from one partition under the key {key:string}')
  .sent(readingEvents.topics.calibrated, within('10s'), (published, { first, second, sensor, key }) =>
    published
      .map((applied) => ({ ...applied, appliedFirst: applied.applied[0], partitions: new Set(applied.partitions).size }))
      .should.contain({ sensor, applied: [first, second], appliedFirst: first, partitions: 1, key }),
  );

Then.Fact('the bus carries a message about the sensor {sensor:string}')
  .sent(readingEvents.sensorsCarried, within('10s'), (sensors, { sensor }) => sensors.should.contain({ sensor }));

When.MessageReceived('an audit of the sensor {sensor:string} is asked for', (incoming: MessageDelivery, { sensor }) =>
  incoming.deliver(auditRequested, { sensor }),
);

Then.Fact('the sensor {sensor:string} is told audited')
  .sent(auditEvents.topics.audited, within('10s'), (audited, { sensor }) => audited.should.contain({ sensor }));
