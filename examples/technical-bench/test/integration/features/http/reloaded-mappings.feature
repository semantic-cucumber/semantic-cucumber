@suite-reloads-mappings
Feature: A stub of the baseline is found again after the suite reloads its mappings

  A suite that manages its WireMock may reload its mappings before each scenario: same names, new
  identifiers. The library still reads the stub of the baseline, by its name and by its route.

  Background:
    Given Ada is a client

  Scenario: A notice is posted, after the suite reloaded its mappings
    When Ada posts the notice "first"
    Then Ada receives 202
    And the catalog receives the notice "first"
    And the catalog notice stub has received the notice "first"

  Scenario: The next scenario still reads the reloaded stub
    When Ada posts the notice "second"
    Then Ada receives 202
    And the catalog receives the notice "second"
    And the catalog notice stub has received the notice "second"
