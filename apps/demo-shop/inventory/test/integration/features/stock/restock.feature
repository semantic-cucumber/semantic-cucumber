Feature: Restock a product

  The warehouse says what arrived, or the day the next delivery comes. Units that come back to
  a product that had none are announced: the customers waiting for it hear of it once.

  Background:
    Given Will is a warehouse operator

  Scenario: Units come back to a product out of stock
    Given the warehouse holds no unit of mug-red, expected back on "2026-11-02"
    When Will takes delivery of 5 mug-red
    Then Will receives 200
    And the stock of mug-red rises from 0 to 5, no delivery expected any more
    And inventory announces that mug-red is back in stock with 5 units

  Scenario: Units added to a product still in stock are not announced
    Given the warehouse holds 2 units of mug-blue
    When Will takes delivery of 3 mug-blue
    Then Will receives 200
    And the stock of mug-blue rises from 2 to 5, no delivery expected any more
    And inventory announces nothing

  Scenario: The warehouse announces the next delivery
    Given the warehouse holds 0 units of mug-red
    When Will announces mug-red back on "2026-11-02"
    Then Will receives 200
    And the next delivery of mug-red is expected on "2026-11-02"
    And inventory announces nothing

  Scenario: Only the warehouse restocks
    Given the warehouse holds 0 units of mug-red
    And an internal service is allowed to reserve stock
    When the internal service takes delivery of 5 mug-red
    Then the internal service receives 403
    And the stock is untouched

  Scenario: An unknown product cannot be restocked
    When Will takes delivery of 5 mug-none
    Then Will receives 404
    And the stock is untouched
