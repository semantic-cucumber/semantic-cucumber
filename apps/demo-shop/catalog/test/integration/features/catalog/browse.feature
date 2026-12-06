Feature: Browse the catalogue

  Anyone browses the products on sale, by category, and reads a product to see its price.
  A draft is not ready to be sold and a withdrawn product is no longer sold: neither is shown.

  Background:
    Given the catalogue holds "mug-blue" on sale at 12.90 in "mugs"
    And the catalogue holds "mug-green" as a draft at 9.90 in "mugs"
    And the catalogue holds "mug-old" withdrawn at 7.50 in "mugs"

  Scenario: A visitor browses a category
    When the visitor browses the "mugs" category
    Then the visitor receives 200
    And the visitor is shown only "mug-blue"

  Scenario: A visitor reads a product on sale
    When the visitor reads the product "mug-blue"
    Then the visitor receives 200
    And the visitor is shown the price 12.90

  Scenario: A withdrawn product is not shown
    When the visitor reads the product "mug-old"
    Then the visitor receives 404

  Scenario: A visitor sees the photos and the description of a product
    Given the catalogue holds "lamp-desk" on sale at 39.00 in "lamps", with the photos "/lamp-1.webp, /lamp-2.webp" and the description "A warm light"
    When the visitor reads the product "lamp-desk"
    Then the visitor receives 200
    And the visitor is shown the photos "/lamp-1.webp, /lamp-2.webp", the first as the main one
    And the visitor is shown the description "A warm light"
