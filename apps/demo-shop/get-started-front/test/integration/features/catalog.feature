Feature: The catalog

  Scenario: A visitor sees the lamps on sale
    Given catalog sells in "lamps":
      | sku        | name       | price |
      | desk-lamp  | Desk lamp  | 2400  |
      | floor-lamp | Floor lamp | 8990  |
    When a visitor browses the catalog
    Then the catalog lists:
      | name       | price  |
      | Desk lamp  | €24.00 |
      | Floor lamp | €89.90 |
