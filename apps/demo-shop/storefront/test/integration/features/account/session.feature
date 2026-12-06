Feature: The session of a returning customer

  A customer whose session cookie is already there is recognised when the app starts; signing out removes it.

  Scenario: A returning customer is already signed in
    Given Alice is a customer
    When Alice opens their account
    Then the account shows "alice@demo-shop.test" signed in

  Scenario: Signing out ends the session
    Given the customer is signed in
    When the customer signs out
    Then no session cookie is set
    And the customer lands on "/"
    And an info toast reads "Signed out"
