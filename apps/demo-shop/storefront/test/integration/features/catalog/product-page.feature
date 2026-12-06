Feature: The product page

  A product page shows the photos catalog has of it, a thumbnail for each, and what catalog says of it. Under the
  reviews, it suggests other products of the same category.

  Scenario: A product with several photos shows each as a thumbnail, the first one large
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00" with the photos:
      | /assets/products/desk-lamp.webp                 |
      | /assets/products/details/desk-lamp-detail.webp  |
      | /assets/products/details/desk-lamp-closeup.webp |
    When a visitor opens the product "desk-lamp"
    Then the gallery offers 3 photos
    And the thumbnail of photo 1 is the one marked as shown
    And the product sheet shows the photo "/assets/products/desk-lamp.webp"

  Scenario: Choosing a thumbnail shows its photo large
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00" with the photos:
      | /assets/products/desk-lamp.webp                 |
      | /assets/products/details/desk-lamp-detail.webp  |
      | /assets/products/details/desk-lamp-closeup.webp |
    When a visitor opens the product "desk-lamp"
    And the visitor looks at photo 2
    Then the product sheet shows the photo "/assets/products/details/desk-lamp-detail.webp"
    And the thumbnail of photo 2 is the one marked as shown

  Scenario: A product with a single photo has no thumbnail
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00" with the photo "/assets/products/desk-lamp.webp"
    When a visitor opens the product "desk-lamp"
    Then the product sheet shows the photo "/assets/products/desk-lamp.webp"
    And the gallery has no thumbnail

  Scenario: The product page says what the product is
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00", described as "A steady, warm light for long evenings."
    When a visitor opens the product "desk-lamp"
    Then the product sheet reads "A steady, warm light for long evenings."

  Scenario: The product page suggests other products of its category
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog sells in "lamps":
      | sku        | name       | price |
      | desk-lamp  | Desk lamp  | 24.00 |
      | floor-lamp | Floor lamp | 89.90 |
      | arc-lamp   | Arc lamp   | 149.00 |
    When a visitor opens the product "desk-lamp"
    Then catalog was asked for the products of "lamps"
    And the page suggests:
      | name       | price   |
      | Floor lamp | €89.90  |
      | Arc lamp   | €149.00 |

  Scenario: Nothing is suggested when the product is alone in its category
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog sells in "lamps":
      | sku       | name      | price |
      | desk-lamp | Desk lamp | 24.00 |
    When a visitor opens the product "desk-lamp"
    Then catalog was asked for the products of "lamps"
    And the page suggests nothing

  Scenario: Clicking the photo of a suggestion opens its page
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog sells "floor-lamp" named "Floor lamp" at "89.90"
    And catalog sells in "lamps":
      | sku        | name       | price |
      | desk-lamp  | Desk lamp  | 24.00 |
      | floor-lamp | Floor lamp | 89.90 |
    When a visitor opens the product "desk-lamp"
    And the visitor clicks the photo of "floor-lamp"
    Then the visitor lands on "/products/floor-lamp"
    And the product sheet shows "Floor lamp" at "€89.90"
