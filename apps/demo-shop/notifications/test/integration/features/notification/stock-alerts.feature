Feature: Hear when a product is back in stock

  A visitor asks, without signing in, to be told when a product out of stock comes back:
  notifications keeps the alert and gives its id, the only key to take it back. When inventory
  announces the product back in stock, everyone waiting for it is mailed once, and their alert
  is forgotten.

  Scenario: A visitor asks to hear when a product is back
    When the visitor asks to be told when "mug-red" is back, at "bob@demo-shop.test"
    Then the visitor receives 201
    And an alert on "mug-red" for "bob@demo-shop.test" is recorded

  Scenario: An alert without a real e-mail address is refused
    When the visitor asks to be told when "mug-red" is back, at "bob"
    Then the visitor receives 400
    And no alert is recorded

  Scenario: A visitor takes an alert back
    Given "bob@demo-shop.test" waits for "mug-red" under the alert "al-7"
    When the visitor takes back the alert "al-7"
    Then the visitor receives 204
    And the alert "al-7" is forgotten

  Scenario: An alert nobody holds cannot be taken back
    When the visitor takes back the alert "al-9"
    Then the visitor receives 404
    And no alert is recorded

  @use-case:tellProductBack
  Scenario: Everyone waiting for a product is mailed when it is back
    Given "bob@demo-shop.test" waits for "mug-red" under the alert "al-7"
    When inventory announces that a product is back in stock:
      """
      { "sku": "mug-red", "available": 5 }
      """
    Then a back-in-stock mail for "mug-red" is sent to "bob@demo-shop.test"
    And the alert "al-7" is forgotten

  @use-case:tellProductBack
  Scenario: A product nobody waits for mails nobody
    When inventory announces that a product is back in stock:
      """
      { "sku": "mug-blue", "available": 5 }
      """
    Then no back-in-stock mail is sent
