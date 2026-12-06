Feature: A session kept in sessionStorage follows the actor who acts

  The page keeps its token in sessionStorage, as MSAL and oidc-client-ts do. The library captures each
  member's sign-in, takes it away when another member acts, and puts it back when the first acts again.

  Scenario: Two members signed in through the page take turns in one browser
    Given Ada is a member
    And Bob is a member
    When Ada asks the page who is signed in
    Then the page says "Ada"
    When Bob asks the page who is signed in
    Then the page says "Bob"
    When Ada asks the page who is signed in
    Then the page says "Ada"

  Scenario: The next scenario starts signed out of the one before
    Given Bob is a member
    And Bob is signed out
    When Bob asks the page who is signed in
    Then the page says "nobody"
