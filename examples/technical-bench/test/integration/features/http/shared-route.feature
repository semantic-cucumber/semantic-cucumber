Feature: Two external APIs on one route are told apart by their mount points

  Background:
    Given Ada is a client

  Scenario: Each external API answers the token call sent under its own mount point
    Given the catalog hands the token "catalog-token"
    And the payment provider hands the token "payments-token"
    When Ada asks for both tokens
    Then Ada receives 200
    And Ada is given the tokens "catalog-token" and "payments-token"
