Feature: A message that is not JSON is read by its decode

  The service publishes its readings in Avro, framed the Confluent way: a zero magic byte, the schema id
  on four bytes, then the Avro body. The library hands the bytes over untouched; the topic's decode reads them.

  Background:
    Given Ada is a client

  Scenario: An Avro message reaches the decode byte for byte, with its key and headers
    When Ada records 21.5 degrees from the sensor "kitchen"
    Then Ada receives 202
    And the service publishes a reading of 21.5 degrees from "kitchen" under the schema 7
    And that reading is keyed by "kitchen", with the header "producer" set to "technical-bench"
