Feature: Who may open which screen

  The catalog is public; the cart, the account and the orders need a signed-in customer; catalog management
  needs a merchandiser. Each refusal is a page of its own: sign-in required (401) leads to signing in, access
  denied (403) does not, and an unknown address shows a not found page (404).

  Scenario: A visitor is asked to sign in before reaching a cart, then led to signing in
    When a visitor asks for "/cart"
    Then the visitor must sign in first
    And a sign-in required notice is shown
    When the visitor chooses to sign in to continue
    Then the visitor lands on "/login"

  Scenario: A merchandiser opens catalog management
    Given the customer is signed in as a merchandiser
    And catalog sells in "lamps":
      | sku       | name      | price |
      | desk-lamp | Desk lamp | 24.00 |
    When the customer opens catalog management
    Then the customer lands on "/admin"
    And the catalog management panel is shown

  Scenario: A customer may not take a product off sale
    Given the customer is signed in
    When the customer takes "Desk lamp" off sale
    Then the customer is refused catalog management
    And an access denied notice is shown

  Scenario: An unknown address shows a not found page
    When a visitor opens an unknown page
    Then the page is not found
    And a not found notice is shown
