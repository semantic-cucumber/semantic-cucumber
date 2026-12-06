Feature: Closing the account

  Closing the account is asked for, then confirmed: customers deletes it, and the session goes with it.

  Scenario: Closing the account asks for confirmation first
    Given the customer is signed in
    When the customer opens their account
    And the customer starts closing their account
    Then closing the account is to confirm

  Scenario: A confirmed closing deletes the account and signs out
    Given the customer is signed in
    And customers accepts to close the account
    When the customer closes their account
    Then customers received the closing of the account
    And no session cookie is set
    And the customer lands on "/"
    And an info toast reads "Your account is closed"
