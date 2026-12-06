Feature: The order history

  The customer's orders, newest first as orders gives them, each leading to its page. An order may be hidden
  from the history; it is not cancelled. (orders has no history route yet: the storefront anticipates it.)

  Background:
    Given the customer is signed in
    And orders lists the orders:
      | id     | sku          | quantity | status    |
      | o-1002 | office-chair | 1        | PLACED    |
      | o-1001 | desk-lamp    | 2        | CANCELLED |

  Scenario: The history lists the customer's orders
    When the customer opens their orders
    Then the history lists:
      | id     | status    |
      | o-1002 | Placed    |
      | o-1001 | Cancelled |

  Scenario: Hiding an order removes it from the history
    Given orders accepts to hide "o-1001"
    When the customer hides "o-1001" from their history
    Then "o-1001" is no longer in the history
    And an info toast reads "Order hidden from your history"
