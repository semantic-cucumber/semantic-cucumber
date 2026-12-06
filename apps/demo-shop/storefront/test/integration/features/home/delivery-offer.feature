Feature: The delivery offer

  Above every page, a banner tells the free delivery from €50. A visitor who closed it does not want it back: the
  browser remembers it, from one visit to the next.

  Scenario: The delivery offer greets a first visit
    When a visitor opens the home page
    Then the delivery offer is shown

  Scenario: A visitor closes the delivery offer, and the browser remembers it
    When a visitor opens the home page
    And the visitor closes the delivery offer
    Then the delivery offer is not shown
    And the browser remembers the delivery offer was closed

  Scenario: A visitor who closed the delivery offer does not see it again
    Given the delivery offer was closed on a previous visit
    When a visitor opens the home page
    Then the delivery offer is not shown
