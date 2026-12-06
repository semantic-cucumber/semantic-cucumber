Feature: Give the delivery address to the services that ship

  An internal service allowed to read addresses — shipping, when an order is confirmed —
  asks customers where to deliver: the customer's default address. A customer without one
  has none to give.

  Background:
    Given Alice is a customer
    And Alice has an account with the password "correct horse"

  Scenario: A service allowed to read addresses gets the default address
    Given Alice has the default address "a-home" in "Paris"
    And an internal service is allowed to read addresses
    When the internal service reads the default address of Alice
    Then the internal service receives 200
    And the internal service is given an address in "Paris"

  Scenario: A customer without a default address has none to give
    Given an internal service is allowed to read addresses
    When the internal service reads the default address of Alice
    Then the internal service receives 404

  Scenario: A service not allowed to read addresses is refused
    Given Alice has the default address "a-home" in "Paris"
    When an internal service reads the default address of Alice
    Then the internal service receives 403
