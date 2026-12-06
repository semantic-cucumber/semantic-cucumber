Feature: A human actor that presents nothing is measured anonymous on a reserved route

  The newcomer is declared without credentials, and the service forgot to guard the opening hours. The scenario
  passes, but proves no right of the newcomer, and the reserved use case is flagged as passed by an actor presenting no
  credentials.

  Scenario: A newcomer with no credentials reads the reserved opening hours
    Given Nina is a newcomer
    When Nina reads the opening hours
    Then Nina receives 200
