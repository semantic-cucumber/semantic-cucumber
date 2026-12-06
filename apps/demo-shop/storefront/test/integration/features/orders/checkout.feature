Feature: Placing the order

  orders takes one product per order: the cart becomes one order per line. The parcel goes to the default
  address customers knows, which the dialog shows before the customer confirms. A refused order keeps the
  dialog open and the cart as it was.

  Background:
    Given the customer is signed in
    And the customer has previously put 2 "Desk lamp" at "24.00" in their cart
    And customers knows the customer's default address "12 rue des Lilas, 75011 Paris"

  Scenario: The order dialog says where the parcel goes
    When the customer opens their cart
    And the customer checks out
    Then the order dialog shows "Delivered to 12 rue des Lilas, 75011 Paris"

  Scenario: Placing the order sends it to orders and opens it
    Given orders accepts the order as "o-1001"
    And orders shows "o-1001": 2 "desk-lamp" at "24.00", "CONFIRMED"
    And shipping has no parcel for "o-1001" yet
    When the customer places the order
    Then orders received an order for 2 "desk-lamp"
    And a success toast reads "Order placed"
    And the customer lands on "/orders/o-1001"
    And the order shows the status "Confirmed"
    And the delivery shows "Not shipped yet"
    And the browser keeps an empty cart

  Scenario: A product no longer sold is refused, and the order stays to place
    Given orders refuses the order: the product is no longer sold
    When the customer places the order
    Then the order is refused
    And orders received an order for 2 "desk-lamp"
    And an error toast reads "Desk lamp is no longer on sale"
    And the order dialog is shown
    And the cart holds "2" "Desk lamp" for "€48.00"

  Scenario: An order that cannot be placed asks to try again
    Given orders is unavailable
    When the customer places the order
    Then orders received an order for 2 "desk-lamp"
    And an error toast reads "The order could not be placed, try again"
    And the order dialog is shown

  Scenario: Escape closes the order dialog
    When the customer opens their cart
    And the customer checks out
    Then the order dialog is shown
    When the customer presses "Escape"
    Then the order dialog is closed
