Feature: The state of the session decides the access

  A customer is signed in by default: the Background only says so. A scenario may undo it (signed out) or
  spoil it (an expired token): the library removes or alters what the customer presents, the suite never
  writes a sign-out of its own.

  Background:
    Given the customer is signed in

  Scenario: A signed-in customer opens their cart
    When the customer opens their cart
    Then the customer lands on "/cart"
    And the cart is shown

  Scenario: A signed-out customer must sign in again
    Given the customer is signed out
    When the customer follows a link to their cart
    Then the customer must sign in first
    And a sign-in required notice is shown

  Scenario: An expired session is no session
    Given the customer's session has expired
    When the customer follows a link to their cart
    Then the customer must sign in first
    And a sign-in required notice is shown
