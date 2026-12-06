Feature: A product's own page

  Each product has an address of its own, which a visitor may open directly. A product catalog no longer
  sells leads back to the catalog.

  Scenario: Opening a product's address shows it
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    When a visitor opens the product "desk-lamp"
    Then the visitor lands on "/products/desk-lamp"
    And the product sheet shows "Desk lamp" at "€24.00"

  Scenario: A product no longer on sale leads back to the catalog
    Given catalog no longer sells "old-lamp"
    And catalog sells in "lamps":
      | sku       | name      | price |
      | desk-lamp | Desk lamp | 24.00 |
    When a visitor opens the product "old-lamp"
    Then the visitor lands on "/products"
    And an info toast reads "This product is no longer on sale"

  Scenario: Hovering the price details tells what the price includes
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    When a visitor opens the product "desk-lamp"
    And the visitor hovers the price details
    Then a hint reads "Prices include VAT. Delivery is free from €50."

  Scenario: Adding a product shows a toast that then goes away
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    When a visitor adds "desk-lamp" to their cart from its page
    Then a success toast reads "Added to your cart"
    And the toast "Added to your cart" is still shown
    And no toast is shown anymore
