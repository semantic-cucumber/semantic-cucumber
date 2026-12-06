Feature: Manage the products

  A merchandiser builds the catalogue: creates a product as a draft, puts it on sale, changes
  its price and withdraws it when it is no longer sold. A change of price and a withdrawal are
  announced, so that the rest of the shop can follow. Only a merchandiser changes the
  catalogue.

  Background:
    Given Mia is a merchandiser

  Scenario: A merchandiser creates a product
    When Mia creates the product "mug-green" named "Green mug" in "mugs" at 9.90
    Then Mia receives 201
    And the product "mug-green" is recorded as a draft at 9.90

  Scenario: A SKU already used is refused
    Given the catalogue holds "mug-blue" on sale at 12.90 in "mugs"
    When Mia creates the product "mug-blue" named "Another mug" in "mugs" at 9.90
    Then Mia receives 409
    And no product is changed

  Scenario: A merchandiser puts a draft on sale
    Given the catalogue holds "mug-green" as a draft at 9.90 in "mugs"
    When Mia puts "mug-green" on sale
    Then Mia receives 200
    And the product "mug-green" goes from "DRAFT" to "ON_SALE"

  Scenario: A merchandiser changes a price
    Given the catalogue holds "mug-blue" on sale at 12.90 in "mugs"
    When Mia changes the price of "mug-blue" to 14.90
    Then Mia receives 200
    And the price of "mug-blue" goes from 12.90 to 14.90
    And catalog announces that the price of "mug-blue" is now 14.90

  Scenario: A price of zero is refused
    Given the catalogue holds "mug-blue" on sale at 12.90 in "mugs"
    When Mia changes the price of "mug-blue" to 0
    Then Mia receives 400
    And no product is changed

  Scenario: A customer cannot change a price
    Given Alice is a customer
    And the catalogue holds "mug-blue" on sale at 12.90 in "mugs"
    When Alice changes the price of "mug-blue" to 1.00
    Then Alice receives 403
    And no product is changed

  Scenario: A merchandiser withdraws a product
    Given the catalogue holds "mug-blue" on sale at 12.90 in "mugs"
    When Mia withdraws "mug-blue" from sale
    Then Mia receives 200
    And the product "mug-blue" goes from "ON_SALE" to "WITHDRAWN"
    And catalog announces that "mug-blue" is withdrawn
