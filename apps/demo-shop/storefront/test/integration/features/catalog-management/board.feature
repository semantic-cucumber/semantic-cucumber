Feature: Managing the catalog

  A merchandiser records products as drafts, puts them on sale and takes them off, and changes their price.
  catalog lists only what is on sale: the board shows those, and what the merchandiser touched during the visit.

  Background:
    Given the customer is signed in as a merchandiser
    And catalog sells in "lamps":
      | sku       | name      | price |
      | desk-lamp | Desk lamp | 24.00 |

  Scenario: A new product is recorded as a draft
    Given catalog records "floor-lamp" named "Floor lamp" at "89.90" as a draft
    When the customer creates "floor-lamp" named "Floor lamp" at "89.90"
    Then catalog received the product "floor-lamp" named "Floor lamp"
    And the board shows "Floor lamp" "Draft" at "€89.90"
    And a success toast reads "Product created"

  Scenario: A product taken off sale is withdrawn
    Given catalog withdraws "desk-lamp" named "Desk lamp" at "24.00"
    When the customer takes "Desk lamp" off sale
    Then catalog was asked to withdraw "desk-lamp"
    And the board shows "Desk lamp" "Withdrawn" at "€24.00"
    And a success toast reads "Desk lamp is withdrawn"

  Scenario: Ticking On sale publishes a draft
    Given catalog records "floor-lamp" named "Floor lamp" at "89.90" as a draft
    And catalog publishes "floor-lamp" named "Floor lamp" at "89.90"
    When the customer puts a new product "floor-lamp" named "Floor lamp" at "89.90" on sale
    Then catalog received the product "floor-lamp" named "Floor lamp"
    And catalog was asked to publish "floor-lamp"
    And a success toast reads "Floor lamp is on sale"
    And the board shows "Floor lamp" "On sale" at "€89.90"

  Scenario: Changing a price replaces the one shown
    Given catalog reprices "desk-lamp" named "Desk lamp" at "21.50"
    When the customer changes the price of "Desk lamp" to "21.50"
    Then catalog was asked to reprice "desk-lamp" at 2150 cents
    And the board shows "Desk lamp" "On sale" at "€21.50"
    And a success toast reads "Price of Desk lamp changed"
