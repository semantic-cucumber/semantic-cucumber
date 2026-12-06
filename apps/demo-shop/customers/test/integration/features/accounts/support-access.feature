Feature: Support reads a customer's account

  Support reads any account to help a customer. A customer reads only their own: the account
  of someone else is refused, whether it exists or not.

  Background:
    Given Alice is a customer
    And Alice has an account with the password "correct horse"
    And Bob is a customer
    And Bob has an account with the password "another one"

  Scenario: Support reads the account of a customer
    Given Sam is a support agent
    When Sam reads the account of Alice
    Then Sam receives 200
    And Sam is shown the e-mail "alice@demo-shop.test"

  Scenario: A customer cannot read the account of another customer
    When Bob reads the account of Alice
    Then Bob receives 403
