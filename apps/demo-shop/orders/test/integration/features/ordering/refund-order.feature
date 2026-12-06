Feature: Refund an order

  Only support refunds, and only a cancelled order: refunding a live order would pay back
  goods still on their way. The payment provider pays the customer back before the order
  is marked refunded.

  Background:
    Given Alice is a customer
    And Sam is a support agent

  Scenario: Support refunds a cancelled order
    Given Alice paid the order "o-2", since cancelled
    When Sam refunds the order "o-2"
    Then Sam receives 200
    And the order "o-2" is refunded
    And the audit trail records the order as "REFUNDED"

  Scenario: A refund the payment provider cannot make leaves the order cancelled
    Given Alice has an order "o-5" that is "CANCELLED"
    And the payment provider is unavailable
    When Sam refunds the order "o-5"
    Then Sam receives 502
    And the payment provider is asked to refund the order "o-5"
    And no order is changed

  Scenario: Support cannot refund an order still confirmed
    Given Alice has an order "o-3" that is "CONFIRMED"
    When Sam refunds the order "o-3"
    Then Sam receives 409
    And no order is changed

  Scenario: A customer cannot refund their own order
    Given Alice has an order "o-4" that is "CANCELLED"
    When Alice refunds the order "o-4"
    Then Alice receives 403
    And no order is changed

  Scenario: An order that does not exist cannot be refunded
    When Sam refunds the order "o-404"
    Then Sam receives 404
    And no order is changed

  Scenario: A visitor cannot refund an order
    Given Alice has an order "o-6" that is "CANCELLED"
    When the visitor refunds the order "o-6"
    Then the visitor receives 401
    And no order is changed
