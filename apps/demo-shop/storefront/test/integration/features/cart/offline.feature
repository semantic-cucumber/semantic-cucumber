Feature: The cart without network

  A customer who loses the network keeps their cart, as the browser keeps it. Checking out waits for the network:
  the order would go nowhere, and the cart says so rather than failing at the last step.

  Scenario: Without network, the cart is kept and checking out waits
    Given the customer is signed in
    And the customer has previously put 2 "Desk lamp" at "24.00" in their cart
    And the customer has no network
    When the customer opens their cart
    Then the cart holds "2" "Desk lamp" for "€48.00"
    And the cart says checking out waits for the network
    And checking out is not offered

  Scenario: With the network, the cart offers to check out
    Given the customer is signed in
    And the customer has previously put 2 "Desk lamp" at "24.00" in their cart
    When the customer opens their cart
    Then the cart says nothing of the network
    And checking out is offered
