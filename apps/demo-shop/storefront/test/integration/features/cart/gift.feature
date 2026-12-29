Feature: Gift wrapping

  A customer may have their order gift-wrapped. orders takes one product per order and each order is a parcel:
  wrapping costs €4.00 per parcel, and each order placed says it is to be wrapped.

  Background:
    Given the customer is signed in
    And the customer has previously put in their cart:
      | quantity | name       | price |
      | 2        | Desk lamp  | 24.00 |
      | 1        | Floor lamp | 89.90 |

  Scenario: Ticking gift wrapping adds its cost per parcel
    When the customer opens their cart
    And the customer chooses gift wrapping
    Then gift wrapping is ticked
    And gift wrapping costs "€8.00"
    And the cart totals "€145.90"

  Scenario: Unticking it takes the cost off again
    When the customer opens their cart
    And the customer chooses gift wrapping
    And the customer no longer wants gift wrapping
    Then gift wrapping is unticked
    And gift wrapping costs nothing
    And the cart totals "€137.90"

  Scenario: Each order placed says it is to be gift-wrapped
    Given customers knows the customer's default address "12 rue des Lilas, 75011 Paris"
    And orders accepts the order as "o-1001"
    When the customer places the order gift-wrapped
    Then orders received a gift-wrapped order for 2 "desk-lamp"
    And orders received a gift-wrapped order for 1 "floor-lamp"
    And a success toast reads "Order placed"
    And the browser keeps an empty cart

  Scenario: An order without gift wrapping says nothing of it
    Given customers knows the customer's default address "12 rue des Lilas, 75011 Paris"
    And orders accepts the order as "o-1001"
    When the customer places the order
    Then orders received an order for 2 "desk-lamp"
    And orders received an order for 1 "floor-lamp"
    And orders received no gift wrapping
