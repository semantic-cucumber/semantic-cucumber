@use-case:auditSensor
Feature: A message reaches the service on the bus its declaration names

  The audits come on a broker of their own. The suite publishes them there, shaped by the factory of that bus, and
  reads on it what the service tells back.

  Scenario: An audit asked for on the second bus reaches the service
    When an audit of the sensor "cellar" is asked for
    Then the sensor "cellar" is told audited
