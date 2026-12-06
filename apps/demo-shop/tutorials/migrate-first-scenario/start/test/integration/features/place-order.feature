Feature: Place an order

  Scenario: A signed-out customer cannot order
    Given I am not signed in
    When I send POST /orders with "mug-blue" and 2
    Then the response status is 401

  Scenario: A signed-in customer orders, and the stock is reserved
    Given I am signed in as "alice@shop.test"
    When I send POST /orders with "mug-blue" and 2
    Then the response status is 201
    And the orders table contains 2 "mug-blue" with status "CONFIRMED"
    And inventory received a reservation of 2 "mug-blue"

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
