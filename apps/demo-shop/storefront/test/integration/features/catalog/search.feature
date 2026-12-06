Feature: Searching the catalog

  catalog has no search route: the storefront narrows the products of the category it already holds, as the
  visitor types, and suggests the matching names.

  Background:
    Given catalog sells in "lamps":
      | sku            | name           | price |
      | desk-lamp      | Desk lamp      | 24.00 |
      | desk-lamp-mini | Desk lamp mini | 19.00 |
      | floor-lamp     | Floor lamp     | 89.90 |
      | reading-light  | Reading light  | 35.00 |

  Scenario: Typing narrows the suggestions, and picking one opens the product
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    When a visitor opens the catalog
    And the visitor searches for "desk"
    Then the suggestions are:
      | name           |
      | Desk lamp      |
      | Desk lamp mini |
    When the visitor picks the suggestion "Desk lamp"
    Then the visitor lands on "/products/desk-lamp"
    And catalog was asked for the product "desk-lamp"
    And the product sheet shows "Desk lamp" at "€24.00"

  Scenario: Clearing the search closes the suggestions
    When a visitor opens the catalog
    And the visitor searches for "lamp"
    Then the suggestions are:
      | name           |
      | Desk lamp      |
      | Desk lamp mini |
      | Floor lamp     |
    When the visitor clears the search
    Then no suggestion is shown
