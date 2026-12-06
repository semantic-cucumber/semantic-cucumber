Feature: The calls of each mock server are counted in the scenario that made them

  Background:
    Given Ada is a client

  Scenario: The three external APIs answer, two under one mock server and one on its own
    Given the catalog hands the token "catalog-1"
    And the payment provider hands the token "payments-1"
    And the carrier hands the token "carrier-1"
    When Ada asks for every token
    Then Ada receives 200
    And Ada is given the tokens "catalog-1", "payments-1" and "carrier-1"

  Scenario: They answer again, each mock server having already received a call
    Given the catalog hands the token "catalog-2"
    And the payment provider hands the token "payments-2"
    And the carrier hands the token "carrier-2"
    When Ada asks for every token
    Then Ada receives 200
    And Ada is given the tokens "catalog-2", "payments-2" and "carrier-2"

  Scenario: Only the carrier answers
    Given the carrier hands the token "carrier-3"
    When Ada asks for the carrier token
    Then Ada receives 200
    And Ada is given the carrier token "carrier-3"
