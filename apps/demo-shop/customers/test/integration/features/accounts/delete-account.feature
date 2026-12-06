Feature: Delete an account

  A customer may delete their account. What identifies them is erased: the account is
  anonymized and its addresses removed. The account itself stays, since past orders still
  refer to it, and customers announces the deletion so that the customer is told.

  Background:
    Given Alice is a customer
    And Alice has an account with the password "correct horse"
    And Alice has the default address "a-home" in "Paris"

  Scenario: A customer deletes the account
    When Alice deletes the account
    Then Alice receives 204
    And the account of Alice is anonymized
    And the addresses of Alice are removed

  Scenario: A visitor cannot delete an account
    When the visitor deletes the account
    Then the visitor receives 401
    And no account is changed
