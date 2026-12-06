Feature: Maybe later

  Beside the cart, a customer keeps what they are not buying now. A line goes from one to the other by drag and
  drop, or by its button for whoever uses a keyboard. What is set aside is kept in the browser too, and never counts
  in the total nor leaves with the order.

  Background:
    Given the customer is signed in

  Scenario: A line set aside for later leaves the total
    Given the customer has previously put in their cart:
      | quantity | name       | price |
      | 2        | Desk lamp  | 24.00 |
      | 1        | Floor lamp | 89.90 |
    When the customer sets "Floor lamp" aside for later
    Then "Floor lamp" is set aside for later
    And "Floor lamp" is no longer in the cart
    And the cart totals "€48.00"
    And the browser keeps 1 "floor-lamp" for later

  Scenario: A line put back counts in the total again
    Given the customer has previously put 2 "Desk lamp" at "24.00" in their cart
    And the customer has previously set aside 1 "Arc lamp" at "149.00" for later
    When the customer puts "Arc lamp" back in their cart
    Then the cart holds "1" "Arc lamp" for "€149.00"
    And the cart totals "€197.00"
    And nothing is set aside for later
    And the browser keeps 1 "arc-lamp" in the cart

  Scenario: What was set aside is still there when the customer comes back
    Given the customer has previously set aside 1 "Arc lamp" at "149.00" for later
    When the customer opens their cart
    Then "Arc lamp" is set aside for later
    And the cart is empty

  Scenario: Only the cart leaves with the order
    Given the customer has previously put 2 "Desk lamp" at "24.00" in their cart
    And the customer has previously set aside 1 "Arc lamp" at "149.00" for later
    And customers knows the customer's default address "12 rue des Lilas, 75011 Paris"
    And orders accepts the order as "o-1001"
    And orders shows "o-1001": 2 "desk-lamp" at "24.00", "CONFIRMED"
    And shipping has no parcel for "o-1001" yet
    When the customer places the order
    Then orders received an order for 2 "desk-lamp"
    And a success toast reads "Order placed"
    And the customer lands on "/orders/o-1001"
    And the browser keeps an empty cart
    And the browser still keeps 1 "arc-lamp" for later
