Feature: Reserve the stock of an order

  Internal services ask inventory to reserve the stock of an order — orders does, for
  instance, for each new order a customer places. When enough units are available,
  inventory takes them and announces the order is confirmed; otherwise it leaves the stock
  untouched and announces a shortage. Either way, the other services learn the outcome
  from the announcement.

  Background:
    Given an internal service is allowed to reserve stock

  @migrated
  Scenario: Enough units are available, the order is confirmed
    Given the warehouse holds 5 units of mug-blue
    When an internal service reserves 2 mug-blue for the order "o-1" of "alice@demo-shop.test"
    Then the internal service receives 200
    And the internal service is told the stock is "RESERVED"
    And the stock of mug-blue drops from 5 to 3
    And inventory announces that the order "o-1" is confirmed

  @migrated
  Scenario: Too few units are available, a shortage is announced
    Given the warehouse holds 1 unit of mug-red
    When an internal service reserves 3 mug-red for the order "o-2" of "bob@demo-shop.test"
    Then the internal service receives 200
    And the internal service is told the stock is "SHORTAGE"
    And the stock is untouched
    And inventory announces a shortage for the order "o-2": 3 requested, 1 available

  @migrated
  Scenario: An invalid reservation is refused
    Given the warehouse holds 5 units of mug-blue
    When an internal service reserves 0 mug-blue for the order "o-3" of "alice@demo-shop.test"
    Then the internal service receives 400
    And the stock is untouched
    And inventory announces nothing
