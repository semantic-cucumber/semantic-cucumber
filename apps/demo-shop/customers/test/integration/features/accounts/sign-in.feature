Feature: Sign in

  A customer signs in with their e-mail and password and gets the token the other services
  accept. After five failed attempts in a row, the account is locked for fifteen minutes:
  even the right password is refused until then.

  Background:
    Given Alice is a customer
    And Alice has an account with the password "correct horse"

  Scenario: A customer signs in with the right password
    When Alice signs in with the password "correct horse"
    Then Alice receives 200
    And Alice is given a token

  Scenario: A wrong password is refused
    When Alice signs in with the password "wrong horse"
    Then Alice receives 401

  Scenario: A locked account refuses even the right password
    Given Alice failed to sign in five times in a row
    When Alice signs in with the password "correct horse"
    Then Alice receives 429
    And no account is changed

  Scenario: A deleted account cannot sign in
    Given Bob is a customer
    And the account of Bob was deleted
    When Bob signs in with the password "correct horse"
    Then Bob receives 401
