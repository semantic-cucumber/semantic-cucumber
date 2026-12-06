Feature: The cart

  Scenario: A visitor must sign in before opening the cart
    When a visitor opens the cart
    Then the visitor must sign in first
