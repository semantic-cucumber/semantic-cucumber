Feature: Hide an order from the history

  A customer hides their own orders from their history. Asked for the order of someone
  else, the shop answers the same 204 and hides nothing: the answer must not tell which
  order ids exist.

  Background:
    Given Alice is a customer

  Scenario: The customer hides their order
    Given an order "o-1" placed by "Alice"
    When Alice hides the order "o-1"
    Then Alice receives 204
    And the order "o-1" is now hidden

  Scenario: Hiding the order of another customer changes nothing
    Given an order "o-2" placed by "Bob"
    When Alice hides the order "o-2"
    Then Alice receives 204
    And no order is changed

  Scenario: A visitor cannot hide an order
    Given an order "o-3" placed by "Alice"
    When the visitor hides the order "o-3"
    Then the visitor receives 401
    And no order is changed
