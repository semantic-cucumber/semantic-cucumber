Feature: A route the page calls at two moments is one route left to verify

  The page reads the price while it loads, and again when the member refreshes it. No operation declares the route: the
  report lists it under each moment, and its title counts it once.

  Scenario: The price read while the page loads is read again by a refresh
    Given Ada is a member
    When Ada refreshes the price
    Then the page shows the price "refreshed 12.90"
