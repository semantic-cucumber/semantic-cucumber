Feature: Two commands of one external API in one use case

  Replacing a notice withdraws the previous one, when there is one, and posts the new one: two
  commands of the catalog, each checked by a phrase of its own. The report shows as a hole an
  operation no scenario of the use case checks, whatever the other operations of the same API.

  Background:
    Given Ada is a client

  Scenario: The first notice is posted with nothing to withdraw
    When Ada posts the notice "opening" as the first one
    Then Ada receives 202
    And the catalog receives the notice "opening"

  Scenario: A notice replaces the previous one
    Given the catalog accepts to withdraw a notice
    When Ada posts the notice "summer" in place of "spring"
    Then Ada receives 202
    And the catalog withdraws the notice "spring"
    And the catalog receives the notice "summer"
