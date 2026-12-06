Feature: A scenario plays the browser under the conditions it states, and leaves the next one the browser as it was

  The time, the network, the screen and the permissions are what the page reads of the browser it runs in: the
  scenario states them in a Given, and the library gives them back before the next scenario.

  Scenario: The page reads the conditions the scenario states
    Given Ada is a member
    And it is "2026-11-04T09:12:00.000Z"
    And the browser is offline
    And the screen is 390 by 844
    And the page may locate the user
    When Ada opens the conditions page
    Then the page reads "2026-11-04T09:12:00.000Z" as now
    And the page says it is "offline"
    And the page is 390 wide
    And locating the user is "granted"

  Scenario: The next scenario finds the browser as it was
    Given Ada is a member
    When Ada opens the conditions page
    Then the page says it is "online"
    And the page is 1280 wide
    And locating the user is "prompt"
