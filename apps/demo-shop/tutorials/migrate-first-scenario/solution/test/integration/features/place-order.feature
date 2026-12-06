Feature: Place an order

  Scenario: A signed-out customer cannot order
    Given I am not signed in
    When I send POST /orders with "mug-blue" and 2
    Then the response status is 401

  @semantic
  Scenario: A signed-in customer orders, and the stock is reserved
    Given the catalog sells "mug-blue" at 12.90
    And inventory can reserve the stock
    When the customer orders 2 units of "mug-blue"
    Then the customer receives 201
    And an order of 2 "mug-blue" is recorded as "CONFIRMED"
    And inventory is asked to reserve 2 "mug-blue"

  Scenario: A product the catalog does not sell is refused
    Given I am signed in as "alice@shop.test"
    When I send POST /orders with "mug-red" and 1
    Then the response status is 422
    And the orders table is empty

  Scenario: When inventory is down, the order waits
    Given I am signed in as "alice@shop.test"
    And inventory is down
    When I send POST /orders with "mug-blue" and 2
    Then the response status is 503
    And the orders table contains 2 "mug-blue" with status "PLACED"
