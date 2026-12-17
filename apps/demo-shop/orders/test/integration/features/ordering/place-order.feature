Feature: Place an order

  A signed-in customer places an order. orders reads the price in the catalogue, records the
  order in the customer's name at that price, then asks inventory to reserve the stock: the
  order is confirmed when the stock is reserved, and awaits stock on a shortage. If inventory
  cannot answer, the order stays placed so that it is not lost. A product the catalogue does
  not sell cannot be ordered, and nothing is recorded while the catalogue cannot answer. An
  order sent again under the same idempotency key gets the first one back: a client that lost
  the answer does not order twice.

  Background:
    Given Alice is a customer

  Scenario: The stock is reserved, the order is confirmed
    Given the catalog sells "mug-blue" at 12.90
    And inventory can reserve the stock
    When Alice orders 2 units of "mug-blue"
    Then Alice receives 201
    And Alice is given the address of the order placed
    And an order of 2 "mug-blue" is recorded for Alice as "CONFIRMED"
    And the order is recorded at 12.90 per unit
    And the audit trail records the order as "PLACED"
    And the audit trail records the order as "CONFIRMED"
    And inventory is asked to reserve 2 "mug-blue" for Alice

  Scenario: A gift wrapped order is recorded as such
    Given the catalog sells "mug-blue" at 12.90
    And inventory can reserve the stock
    When Alice orders 1 unit of "mug-blue", gift wrapped
    Then Alice receives 201
    And an order of 1 "mug-blue" is recorded for Alice as "CONFIRMED"
    And the order is recorded gift wrapped
    And the audit trail records the order as "PLACED"
    And the audit trail records the order as "CONFIRMED"
    And inventory is asked to reserve 1 "mug-blue" for Alice

  Scenario: The stock is short, the order awaits it
    Given the catalog sells "mug-red" at 9.90
    And inventory is out of stock
    When Alice orders 3 units of "mug-red"
    Then Alice receives 201
    And the following order is recorded:
      | sku     | quantity | status         |
      | mug-red | 3        | AWAITING_STOCK |
    And the audit trail records the order as "PLACED"
    And the audit trail records the order as "AWAITING_STOCK"
    And inventory is asked to reserve 3 "mug-red" for Alice

  Scenario: Inventory is unavailable, the order stays placed
    Given the catalog sells "mug-blue" at 12.90
    And inventory is unavailable
    When Alice orders 1 unit of "mug-blue"
    Then Alice receives 503
    And the following order is recorded:
      | sku      | quantity | status |
      | mug-blue | 1        | PLACED |
    And the audit trail records the order as "PLACED"
    And inventory is asked to reserve 1 "mug-blue" for Alice

  Scenario: A product the catalogue no longer sells cannot be ordered
    Given the catalog no longer sells "mug-old"
    When Alice orders 1 unit of "mug-old"
    Then Alice receives 422
    And no order is recorded
    And inventory is never called

  Scenario: Nothing is recorded while the catalogue is unavailable
    Given the catalog is unavailable
    When Alice orders 1 unit of "mug-blue"
    Then Alice receives 503
    And no order is recorded
    And inventory is never called

  Scenario: An invalid order is refused
    When Alice orders 0 units of "mug-blue"
    Then Alice receives 400
    And no order is recorded
    And inventory is never called

  Scenario: A customer who is not signed in cannot order
    Given Alice is not signed in
    When Alice orders 1 unit of "mug-blue"
    Then Alice receives 401
    And no order is recorded
    And inventory is never called

  Scenario: Support cannot place an order
    Given Sam is a support agent
    When Sam orders 1 unit of "mug-blue"
    Then Sam receives 403
    And no order is recorded
    And inventory is never called

  Scenario: A visitor cannot place an order
    When the visitor orders 1 unit of "mug-blue"
    Then the visitor receives 401
    And no order is recorded
    And inventory is never called

  Scenario: An order sent again under the same idempotency key is not placed twice
    Given Alice placed the order "o-1" under the idempotency key "k-1"
    When Alice orders 2 units of "mug-blue" again, under the idempotency key "k-1"
    Then Alice receives 200
    And Alice is answered the order "o-1"
    And no order is recorded
    And inventory is never called
