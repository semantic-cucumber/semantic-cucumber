Feature: A CommonJS suite has its systems named as it declared them

  Background:
    Given Ada is a shopper

  Scenario: An order is checked on a table kept in a variable
    When Ada orders the product "kettle"
    Then Ada receives 201
    And the shelf is filled for "kettle"

  Scenario: An order is checked on an operation taken out of its API
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a pickup is asked for
