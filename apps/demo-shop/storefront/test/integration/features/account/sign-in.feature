Feature: Signing in

  Signing in asks customers for a token with the e-mail and the password, keeps it in a session cookie and
  opens the catalog. A refused password keeps the visitor on the sign-in page, with the reason, and no session.

  Scenario: A visitor signs in and lands on the catalog
    Given customers accepts the password of "alice@demo-shop.test"
    When a visitor signs in as "alice@demo-shop.test" with the password "correct horse"
    Then customers received a sign-in for "alice@demo-shop.test"
    And a session cookie is set
    And the visitor lands on "/products"
    And the header shows "alice@demo-shop.test" signed in
    And a success toast reads "Welcome back"

  Scenario: A wrong password is refused
    Given customers refuses the password
    When a visitor signs in as "alice@demo-shop.test" with the password "wrong"
    Then customers received a sign-in for "alice@demo-shop.test"
    And the sign-in is refused
    And a sign-in error reads "Wrong e-mail or password."
    And no session cookie is set
    And the visitor lands on "/login"
