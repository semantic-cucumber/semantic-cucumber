Feature: Back in stock

  inventory tells what is out of stock. Such a product cannot be added to the cart; its page says when it is
  expected back and offers to be told by e-mail. A visitor types their address, a signed-in customer finds theirs.
  When inventory cannot answer, the products stay on sale: orders has the last word.

  Scenario: The catalog marks what is out of stock
    Given catalog sells in "lamps":
      | sku          | name         | price  |
      | desk-lamp    | Desk lamp    | 24.00  |
      | light-column | Light column | 119.00 |
    And inventory has no "light-column" left
    When a visitor opens the catalog
    Then the catalog shows "Light column" "Out of stock"
    And the catalog shows "Desk lamp" "In stock"

  Scenario: A product out of stock says when it is back, and cannot be added
    Given catalog sells "light-column" named "Light column" at "119.00"
    And inventory has no "light-column" left, expected back on "2026-11-02"
    When a visitor opens the product "light-column"
    Then the product sheet says "Out of stock · expected back on 2 November"
    And the product cannot be added to the cart

  Scenario: When inventory cannot tell, the product stays on sale
    Given catalog sells "light-column" named "Light column" at "119.00"
    And inventory cannot tell the stock
    When a visitor opens the product "light-column"
    Then the product can be added to the cart

  Scenario: A visitor leaves their e-mail to be told
    Given catalog sells "light-column" named "Light column" at "119.00"
    And inventory has no "light-column" left
    And notifications accepts the alert as "al-1"
    When a visitor asks to be told at "sam@example.com" when "light-column" is back
    Then notifications received an alert for "light-column" to "sam@example.com"
    And the alert is set for "sam@example.com"

  Scenario: A signed-in customer finds their e-mail already there, and may ask for the deals too
    Given the customer is signed in
    And catalog sells "light-column" named "Light column" at "119.00"
    And inventory has no "light-column" left
    And notifications accepts the alert as "al-1"
    When the customer asks to be told when "light-column" is back, with the deals of its category
    Then notifications received an alert for "light-column" to "customer@demo-shop.test"
    And notifications was asked for the deals of the category too
    And the alert is set for "customer@demo-shop.test"

  Scenario: Cancelling the alert offers to set it again
    Given catalog sells "light-column" named "Light column" at "119.00"
    And inventory has no "light-column" left
    And notifications accepts the alert as "al-1"
    And notifications accepts to cancel "al-1"
    When a visitor cancels the alert they set at "sam@example.com" for "light-column"
    Then notifications received an alert for "light-column" to "sam@example.com"
    And notifications received the cancellation of "al-1"
    And the alert can be set again

  Scenario: An address that is not one is refused before anything is sent
    Given catalog sells "light-column" named "Light column" at "119.00"
    And inventory has no "light-column" left
    When a visitor asks to be told at "sam-at-example" when "light-column" is back
    Then the alert is refused: "Enter a valid e-mail address"
    And notifications received no alert

  Scenario: An alert that cannot be set says so, and can be set again
    Given catalog sells "light-column" named "Light column" at "119.00"
    And inventory has no "light-column" left
    And notifications cannot take the alert
    When a visitor asks to be told at "sam@example.com" when "light-column" is back
    Then notifications received an alert for "light-column" to "sam@example.com"
    And an error toast reads "The alert could not be set, try again"
    And the alert can be set again
