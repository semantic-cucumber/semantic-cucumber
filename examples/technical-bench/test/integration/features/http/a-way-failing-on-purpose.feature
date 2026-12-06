Feature: A scenario whose default way passes and another way fails

  The other way sends a query the scenario does not expect, on purpose: the run fails on that way alone, and the
  report must say the scenario failed and name the way. Played alone, by test/expect-failing-way.ts.

  @failing-way
  Scenario: The echo of a query read by one of its ways
    Given Ada is a client
    When Ada reads the echo with the query "page=2" by one of its ways
    Then Ada receives 200
    And the service received from Ada the query parameter "page" set to "2"
