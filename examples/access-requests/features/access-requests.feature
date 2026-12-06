Feature: Support access requests

  A customer asks that support may read one of their orders. The API shares the
  order with helpdesk, our support partner, and records the request in its own database.

  Scenario: A customer shares an order read-only with support
    Given "Alice" is a customer
    And the order "order-1042" exists in helpdesk
    When Alice requests a support access to the order "order-1042"
    Then Alice receives 201
    And the order "order-1042" is shared read-only with support
    And an access request is recorded for order "order-1042"

  Scenario: A restricted customer is refused
    Given "Alice" is a customer
    And the account of Alice is restricted
    And the order "order-1042" exists in helpdesk
    When Alice requests a support access to the order "order-1042"
    Then Alice receives 403
    And no order is shared with support
    And helpdesk is never called
    And no access request is recorded for order "order-1042"
