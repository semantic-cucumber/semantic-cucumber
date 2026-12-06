Feature: The home page

  The one screen a visitor sees first: what the shop offers, and the two ways in — browsing the catalog,
  which is public, or signing in.

  Scenario: A visitor discovers the shop
    When a visitor opens the home page
    Then the home page presents the shop

  Scenario: A visitor goes to sign in from the home page
    When a visitor opens the home page
    And the visitor chooses to sign in
    Then the visitor lands on "/login"

  Scenario: A visitor goes to the catalog from the home page
    When a visitor opens the home page
    And the visitor chooses to browse the catalog
    Then the visitor lands on "/products"
