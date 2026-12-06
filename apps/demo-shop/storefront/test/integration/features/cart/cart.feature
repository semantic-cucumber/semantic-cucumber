Feature: The cart

  The cart is kept in the browser: what a customer puts in is still there when they come back. Changing a
  quantity or removing a line updates the totals at once.

  Background:
    Given the customer is signed in

  Scenario: A product added from the catalog is kept in the browser
    Given catalog sells in "lamps":
      | sku       | name      | price |
      | desk-lamp | Desk lamp | 24.00 |
    When the customer adds "Desk lamp" to their cart from the catalog
    Then the browser keeps 1 "desk-lamp" in the cart
    And a success toast reads "Added to your cart"

  Scenario: A returning customer finds their cart
    Given the customer has previously put 2 "Desk lamp" at "24.00" in their cart
    When the customer opens their cart
    Then the cart holds "2" "Desk lamp" for "€48.00"
    And the cart totals "€48.00"

  Scenario: Increasing a quantity updates the totals
    Given the customer has previously put 2 "Desk lamp" at "24.00" in their cart
    When the customer increases the quantity of "Desk lamp"
    Then the cart holds "3" "Desk lamp" for "€72.00"
    And the cart totals "€72.00"
    And the browser keeps 3 "desk-lamp" in the cart

  Scenario: Removing the last line empties the cart
    Given the customer has previously put 1 "Desk lamp" at "24.00" in their cart
    When the customer removes "Desk lamp" from their cart
    Then "Desk lamp" is no longer in the cart
    And the cart is empty
