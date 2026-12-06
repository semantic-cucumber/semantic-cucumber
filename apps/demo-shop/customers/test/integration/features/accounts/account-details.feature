Feature: Keep the account details

  A signed-in customer reads their account and keeps their delivery addresses. The first
  address becomes the default one, where orders are shipped; the customer may choose another
  one later.

  Background:
    Given Alice is a customer
    And Alice has an account with the password "correct horse"

  Scenario: A customer reads the account details
    When Alice reads the account details
    Then Alice receives 200
    And Alice is shown the name "Alice"

  Scenario: A customer who is not signed in cannot read the account details
    Given Alice is not signed in
    When Alice reads the account details
    Then Alice receives 401

  Scenario: The first delivery address becomes the default one
    When Alice adds the delivery address "1 rue de la Paix", "75002" "Paris"
    Then Alice receives 201
    And the address "1 rue de la Paix" in "Paris" is recorded as the default one of Alice

  Scenario: An address with an invalid postal code is refused
    When Alice adds the delivery address "1 rue de la Paix", "7500" "Paris"
    Then Alice receives 400
    And no address is recorded

  Scenario: A customer chooses another default address
    Given Alice has the default address "a-home" in "Paris"
    And Alice has another address "a-work" in "Lyon"
    When Alice makes "a-work" the default address
    Then Alice receives 200
    And the default address of Alice moves from "a-home" to "a-work"
