Feature: Cancel an order

  A customer cancels their own order while it is not cancelled yet; support may cancel any
  order. The cancellation is audited like every change of status, and announced: shipping
  stops a parcel not handed over yet. A confirmed order holds stock in inventory: it is given
  back before the order is cancelled, or it could never be sold again.

  Background:
    Given Alice is a customer
    And Alice has an order "o-1" that is "CONFIRMED"

  Scenario: The customer cancels their order, its stock goes back to inventory
    Given inventory can release the stock
    When Alice cancels the order "o-1"
    Then Alice receives 200
    And inventory is asked to release 1 "mug-blue" of the order "o-1"
    And the order "o-1" is now "CANCELLED"
    And the audit trail records the order as "CANCELLED"
    And orders announces that the order "o-1" is cancelled

  Scenario: Support cancels the order of a customer
    Given Sam is a support agent
    And inventory can release the stock
    When Sam cancels the order "o-1"
    Then Sam receives 200
    And inventory is asked to release 1 "mug-blue" of the order "o-1"
    And the order "o-1" is now "CANCELLED"
    And the audit trail records the order as "CANCELLED"
    And orders announces that the order "o-1" is cancelled

  Scenario: An order awaiting stock is cancelled without asking inventory
    Given Alice has an order "o-2" that is "AWAITING_STOCK"
    When Alice cancels the order "o-2"
    Then Alice receives 200
    And the order "o-2" is now "CANCELLED"
    And inventory is never called
    And orders announces that the order "o-2" is cancelled

  Scenario: Inventory cannot release the stock, the order stays confirmed
    Given inventory cannot release the stock
    When Alice cancels the order "o-1"
    Then Alice receives 502
    And inventory is asked to release 1 "mug-blue" of the order "o-1"
    And no order is changed

  Scenario: A visitor cannot cancel an order
    When the visitor cancels the order "o-1"
    Then the visitor receives 401
    And no order is changed

  Scenario: A customer cannot cancel the order of another customer
    Given Bob is a customer
    When Bob cancels the order "o-1"
    Then Bob receives 403
    And no order is changed

  Scenario: An order that does not exist cannot be cancelled
    When Alice cancels the order "o-404"
    Then Alice receives 404
    And no order is changed
    And inventory is never called
