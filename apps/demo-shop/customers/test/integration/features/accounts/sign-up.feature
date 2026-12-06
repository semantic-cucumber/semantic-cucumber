Feature: Create an account

  Anyone may create an account with an e-mail, a name and a password of at least eight
  characters. customers records it and announces the registration, which the other services
  react to — notifications welcomes the new customer. An e-mail already used is refused: one
  person, one account.

  Scenario: A visitor creates an account
    When a visitor signs up as "carol@demo-shop.test" named "Carol" with the password "correct horse"
    Then the visitor receives 201
    And an account is created for "carol@demo-shop.test" named "Carol"
    And customers announces that "carol@demo-shop.test" registered

  Scenario: An e-mail already used is refused
    Given Alice is a customer
    And Alice has an account with the password "correct horse"
    When a visitor signs up as "alice@demo-shop.test" named "Alice" with the password "another one"
    Then the visitor receives 409
    And no account is created
    And customers announces nothing

  Scenario: An e-mail that is not one is refused
    When a visitor signs up as "carol" named "Carol" with the password "correct horse"
    Then the visitor receives 400
    And no account is created

  Scenario: A password that is too short is refused
    When a visitor signs up as "carol@demo-shop.test" named "Carol" with the password "short"
    Then the visitor receives 400
    And no account is created
