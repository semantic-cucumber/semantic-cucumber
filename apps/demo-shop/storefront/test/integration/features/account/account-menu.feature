Feature: The account menu

  The signed-in customer's address in the header opens the menu of their account: their orders, their account,
  catalog management for a merchandiser, and signing out. It closes when an entry is chosen, on Escape, or on a
  click elsewhere.

  Scenario: The account menu offers the customer's pages and signing out
    Given the customer is signed in
    When the customer opens their cart
    And the customer opens their account menu
    Then the account menu is open
    And the account menu offers:
      | entry      |
      | My orders  |
      | My account |
      | Sign out   |

  Scenario: A merchandiser's account menu leads to catalog management too
    Given the customer is signed in as a merchandiser
    When the customer opens their cart
    And the customer opens their account menu
    Then the account menu offers:
      | entry              |
      | My orders          |
      | My account         |
      | Catalog management |
      | Sign out           |

  Scenario: Choosing an entry opens its page and closes the menu
    Given the customer is signed in
    And orders lists the orders:
      | id     | sku       | quantity | status    |
      | o-1001 | desk-lamp | 1        | CONFIRMED |
    When the customer opens their cart
    And the customer chooses "My orders" in their account menu
    Then the customer lands on "/orders"
    And the account menu is closed

  Scenario: Signing out from the account menu ends the session
    Given the customer is signed in
    When the customer opens their cart
    And the customer chooses "Sign out" in their account menu
    Then no session cookie is set
    And the customer lands on "/"
    And an info toast reads "Signed out"

  Scenario: Escape closes the account menu
    Given the customer is signed in
    When the customer opens their cart
    And the customer opens their account menu
    And the customer presses "Escape"
    Then the account menu is closed

  Scenario: A click elsewhere closes the account menu
    Given the customer is signed in
    When the customer opens their cart
    And the customer opens their account menu
    And the customer clicks elsewhere on the page
    Then the account menu is closed
