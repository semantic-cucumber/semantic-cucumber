@use-case:calibrateSensor
Feature: An event the suite publishes in Avro reaches the service with its key, in its order

  The calibrator publishes in Avro, framed the Confluent way, keyed by the sensor. The suite shapes the message by
  the calibrator's factory, which returns bytes, and publishes it with the key its declaration reads from the payload.
  The topic has three partitions: only the key keeps two calibrations of one sensor in their order.

  Scenario: Two calibrations of one sensor are applied in their order, from one partition, under their key
    When the sensor "attic" is calibrated by 0.5 then by -1.25
    Then the service applies 0.5 then -1.25 to "attic", both read from one partition under the key "attic"
