Feature: A mock posed for after a write answers once the write is accepted

  Background:
    Given Ada is a client

  Scenario: The catalog hands another token once one is revoked, under its mount point
    Given the catalog hands the token "catalog-first"
    And the catalog revokes tokens
    And the catalog hands the token "catalog-renewed" once one is revoked
    When Ada renews the catalog token
    Then Ada receives 200
    And Ada is given the token "catalog-first" then "catalog-renewed"
