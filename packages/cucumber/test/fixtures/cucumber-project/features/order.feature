Feature: Order management

  Scenario: Delete an order
    Given an order named "A-1042" exists
    When the user deletes the order "A-1042"
    Then the order "A-1042" is no longer displayed
