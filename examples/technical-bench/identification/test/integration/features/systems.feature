Feature: Each system a scenario touches is one card of the report, under its own name

  Background:
    Given Ada is a shopper

  Scenario: An order is read from a table taken out of its database
    When Ada orders the product "kettle"
    Then Ada receives 201
    And an order of "kettle" is recorded

  Scenario: A cart line is read from a table taken out under another name
    When Ada keeps the product "teapot" in the cart
    Then Ada receives 201
    And a cart line of "teapot" is recorded
    And no order is recorded

  Scenario: The query an order sends to the warehouse is checked
    When Ada orders the product "mug"
    Then Ada receives 201
    And the warehouse is asked the stock once

  Scenario: The content of the shop database is read back
    When Ada orders the product "plate"
    Then Ada receives 201
    And the shop holds exactly one order, of "plate"

  Scenario: An order leaves the cart empty
    When Ada orders the product "bowl"
    Then Ada receives 201
    And the cart is empty

  Scenario: An order is placed while the mail service is down
    Given the mail service is down
    When Ada orders the product "spoon"
    Then Ada receives 201

  Scenario: An order is refused while the warehouse cannot reserve
    Given the warehouse cannot reserve any stock
    When Ada orders the product "fork"
    Then Ada receives 503

  Scenario: The order mail is checked on the mailbox
    When Ada orders the product "fork-spoon"
    Then Ada receives 201
    And the order mail is sent

  Scenario: The order mail is checked through a gathering under a free name
    When Ada orders the product "ladle"
    Then Ada receives 201
    And the order notices are sent

  Scenario: The order mail is checked through a slice of a gathering
    When Ada orders the product "whisk"
    Then Ada receives 201
    And the order digest is sent

  Scenario: The order mail is checked through a slice that also reads an unsent receipt
    When Ada orders the product "ladder"
    Then Ada receives 201
    And one order mail or receipt is sent
