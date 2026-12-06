Feature: Every reserved screen has its anonymous case

  A visitor without a session who asks for a reserved screen is sent to sign in first: the rule the
  Anonymous column of the rights matrix checks, screen by screen.

  Scenario Outline: A visitor asking for <screen> must sign in first
    When a visitor asks for "<address>"
    Then the visitor must sign in first

    Examples:
      | screen             | address    |
      | the cart           | /cart      |
      | an order           | /orders/12 |
      | the account        | /account   |
      | catalog management | /admin     |
