Feature: Place an order

  Scenario: A signed-out customer cannot order
    Given the customer is not signed in
    When the customer orders 2 units of "mug-blue"
    Then the customer receives 401

  Scenario: A signed-in customer orders, and the stock is reserved
    Given the catalog sells "mug-blue" at 12.90
    And inventory can reserve the stock
    When the customer orders 2 units of "mug-blue"
    Then the customer receives 201
    And an order of 2 "mug-blue" is recorded as "CONFIRMED"
    And inventory is asked to reserve 2 "mug-blue"
