Feature: Product photos

  catalog gives a product its photo. A product without one, or whose photo cannot be loaded, shows the drawing of
  its category instead. The cart keeps the photo of what was put in.

  Scenario: Each product of the catalog shows its photo, or the drawing when it has none
    Given catalog sells in "lamps":
      | sku       | name      | price | photo                           |
      | desk-lamp | Desk lamp | 24.00 | /assets/products/desk-lamp.webp |
      | old-lamp  | Old lamp  | 12.00 |                                 |
    When a visitor opens the catalog
    Then the catalog shows the photos:
      | name      | photo                           |
      | Desk lamp | /assets/products/desk-lamp.webp |
      | Old lamp  |                                 |

  Scenario: A photo that cannot be loaded leaves the drawing
    Given catalog sells in "lamps":
      | sku       | name      | price | photo                         |
      | desk-lamp | Desk lamp | 24.00 | /assets/products/missing.webp |
    When a visitor opens the catalog
    Then the catalog shows "Desk lamp" without a photo

  Scenario: The product page shows the photo
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00" with the photo "/assets/products/desk-lamp.webp"
    When a visitor opens the product "desk-lamp"
    Then the product sheet shows the photo "/assets/products/desk-lamp.webp"

  Scenario: The cart keeps the photo of what was put in
    Given the customer is signed in
    And catalog sells "desk-lamp" named "Desk lamp" at "24.00" with the photo "/assets/products/desk-lamp.webp"
    When the customer adds "desk-lamp" to their cart from its page
    Then the browser keeps "desk-lamp" in the cart with the photo "/assets/products/desk-lamp.webp"
    And a success toast reads "Added to your cart"

  Scenario: The cart shows the photo of each line it keeps
    Given the customer has previously put 1 "Desk lamp" at "24.00" in their cart
    When the customer opens their cart
    Then the cart shows "Desk lamp" with the photo "/assets/products/desk-lamp.webp"
