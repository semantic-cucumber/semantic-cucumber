Feature: List my orders

  A signed-in customer reads their history: their own orders, the latest placed first. An
  order they hid leaves the history, and nobody reads the history of someone else, support
  included.

  Background:
    Given Alice is a customer

  Scenario: The customer reads their orders, the latest first
    Given Alice placed these orders:
      | id  | status    | placed_at  |
      | o-1 | CONFIRMED | 3 days ago |
      | o-2 | CANCELLED | 2 days ago |
    When Alice lists their orders
    Then Alice receives 200
    And Alice is shown the orders "o-2, o-1"

  Scenario: An order the customer hid leaves the history
    Given Alice placed these orders:
      | id  | status    | placed_at  | visibility |
      | o-1 | CONFIRMED | 3 days ago | SHOWN      |
      | o-2 | CANCELLED | 2 days ago | HIDDEN     |
    When Alice lists their orders
    Then Alice receives 200
    And Alice is shown the orders "o-1"

  Scenario: The orders of another customer are not listed
    Given an order "o-3" placed by "Bob"
    When Alice lists their orders
    Then Alice receives 200
    And Alice is shown no order

  Scenario: A visitor has no history
    When the visitor lists their orders
    Then the visitor receives 401

  Scenario: Support has no history of its own
    Given Sam is a support agent
    When Sam lists their orders
    Then Sam receives 403
