Feature: The report names each system however the project wrote it

  Background:
    Given Ada is a shopper

  Scenario: An order is checked on a system whose variable is annotated
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a gift card is recorded for "kettle"

  Scenario: An order is checked on a system kept in an object
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a voucher is recorded for "kettle"

  Scenario: An order is checked on a system built by a function
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a review is recorded for "kettle"

  Scenario: An order is checked on a subclass of a declared view
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a return is recorded for "kettle"

  Scenario: An order is checked on a name held by a constant
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a coupon is recorded for "kettle"

  Scenario: An order is checked on a variable name two files share
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a refund is recorded for "kettle"

  Scenario: An order is checked on a system imported under another name
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a wishlist is recorded for "kettle"

  Scenario: An order is checked on a system reached through an alias
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a stock hold is recorded for "kettle"

  Scenario: An order is checked on a system exported by default
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a rating is recorded for "kettle"

  Scenario: An order is checked on a table kept in a variable
    When Ada orders the product "kettle"
    Then Ada receives 201
    And the aliased shelf is filled for "kettle"

  Scenario: An order is checked on a table reached by brackets
    When Ada orders the product "kettle"
    Then Ada receives 201
    And the bracketed shelf is filled for "kettle"

  Scenario: An order is checked on tables read together under a name
    When Ada orders the product "kettle"
    Then Ada receives 201
    And the grouped shelves are filled for "kettle"

  Scenario: An order is checked on a slice derived from a table
    When Ada orders the product "kettle"
    Then Ada receives 201
    And the sliced shelf is filled for "kettle"

  Scenario: An order is checked on a variable name two files share, the other file
    When Ada orders the product "kettle"
    Then Ada receives 201
    And an invoice is recorded for "kettle"

  Scenario: An order is checked on an operation taken out of its API
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a receipt is sent

  Scenario: An order is refused while an API reached through an alias is down
    Given no courier can come
    When Ada orders the product "kettle"
    Then Ada receives 503

  Scenario: An order is placed while two mailboxes under one variable name are down
    Given no refund mail can leave
    And no invoice mail can leave
    When Ada orders the product "kettle"
    Then Ada receives 201
    And a refund mail is posted
    And an invoice mail is posted
