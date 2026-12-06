Feature: Only internal services allowed to reserve may reserve stock

  Reserving takes stock away from every other order, so inventory only accepts it from an
  internal service that presents its token (otherwise 401) and was granted the right to
  reserve (otherwise 403). A refused reservation touches nothing and announces nothing.

  Scenario: A service without credentials is not recognised
    Given the warehouse holds 5 units of mug-blue
    And an internal service is allowed to reserve stock
    And the internal service presents no credentials
    When the internal service reserves 1 mug-blue for the order "o-4" of "alice@demo-shop.test"
    Then the internal service receives 401
    And the stock is untouched
    And inventory announces nothing

  Scenario: A service not allowed to reserve is refused
    Given the warehouse holds 5 units of mug-blue
    When an internal service reserves 1 mug-blue for the order "o-5" of "alice@demo-shop.test"
    Then the internal service receives 403
    And the stock is untouched
    And inventory announces nothing
