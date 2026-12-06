Feature: A message is read across the topics of a bus

  One slice reads the two topics of the bus together and keeps the sensor each message is about. A phrase that
  reads the slice has read both topics, and a message is told once, by the topic that carried it.

  Background:
    Given Ada is a client

  Scenario: A reading is found on the bus without naming its topic
    When Ada records 18.5 degrees from the sensor "cellar"
    Then Ada receives 202
    And the bus carries a message about the sensor "cellar"
