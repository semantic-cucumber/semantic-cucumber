Feature: Read the stock of products

  Anybody reads the stock of the products they ask for: the storefront tells a visitor what is
  out of stock, and the day it comes back when the warehouse announced one. A product inventory
  does not hold is left out.

  Scenario: A visitor reads the stock of two products
    Given the warehouse holds 5 units of mug-blue
    And the warehouse holds no unit of mug-red, expected back on "2026-11-02"
    When the visitor reads the stock of "mug-blue,mug-red,mug-none"
    Then the visitor receives 200
    And the visitor is shown 5 units of mug-blue
    And the visitor is shown mug-red expected back on "2026-11-02"
    And the visitor is shown nothing of mug-none
