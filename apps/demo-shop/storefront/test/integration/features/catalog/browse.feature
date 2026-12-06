Feature: Browsing the catalog

  The catalog is public. It shows the products catalog has on sale in the chosen category, at their price;
  when catalog cannot answer, the storefront says so and lets the visitor try again.

  Scenario: The catalog lists the products on sale in the first category
    Given catalog sells in "lamps":
      | sku        | name       | price |
      | desk-lamp  | Desk lamp  | 24.00 |
      | floor-lamp | Floor lamp | 89.90 |
    When a visitor opens the catalog
    Then the catalog lists:
      | name       | price  |
      | Desk lamp  | €24.00 |
      | Floor lamp | €89.90 |

  Scenario: Choosing a category lists its products
    Given catalog sells in "lamps":
      | sku       | name      | price |
      | desk-lamp | Desk lamp | 24.00 |
    And catalog sells in "chairs":
      | sku          | name         | price  |
      | office-chair | Office chair | 150.00 |
    When a visitor opens the catalog
    And the visitor chooses the category "Chairs"
    Then catalog was asked for the products of "chairs"
    And the catalog lists "Office chair"

  Scenario: The catalog fails to load, says so, then loads when tried again
    Given catalog cannot list "lamps"
    When a visitor opens the catalog
    Then the catalog failed to load
    And an error toast reads "The catalog could not be loaded"
    Given catalog sells in "lamps":
      | sku       | name      | price |
      | desk-lamp | Desk lamp | 24.00 |
    When the visitor retries loading the catalog
    Then the catalog lists "Desk lamp"

  Scenario: Clicking a product's photo opens its page
    Given catalog sells in "lamps":
      | sku       | name      | price |
      | desk-lamp | Desk lamp | 24.00 |
    And catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    When a visitor opens the catalog
    And the visitor clicks the photo of "desk-lamp"
    Then the visitor lands on a product page
    And the product sheet shows "Desk lamp" at "€24.00"
