Feature: Release the stock of a cancelled order

  When a confirmed order is cancelled, orders gives its stock back: inventory puts the units
  back on the shelf, where the next order can take them. Releasing gives stock to every
  other order, so it asks the same right as reserving.

  Scenario: The units of a cancelled order go back on the shelf
    Given an internal service is allowed to reserve stock
    And the warehouse holds 3 units of mug-blue
    When the internal service releases 2 mug-blue of the order "o-1"
    Then the internal service receives 204
    And the stock of mug-blue rises from 3 to 5
    And inventory announces nothing

  Scenario: A service not allowed to reserve cannot release stock either
    Given the warehouse holds 3 units of mug-blue
    When an internal service releases 2 mug-blue of the order "o-2"
    Then the internal service receives 403
    And the stock is untouched

  Scenario: A service without credentials cannot release stock
    Given the warehouse holds 3 units of mug-blue
    And an internal service is allowed to reserve stock
    And the internal service presents no credentials
    When the internal service releases 2 mug-blue of the order "o-3"
    Then the internal service receives 401
    And the stock is untouched

  Scenario: An invalid release is refused
    Given an internal service is allowed to reserve stock
    And the warehouse holds 3 units of mug-blue
    When the internal service releases 0 mug-blue of the order "o-4"
    Then the internal service receives 400
    And the stock is untouched
