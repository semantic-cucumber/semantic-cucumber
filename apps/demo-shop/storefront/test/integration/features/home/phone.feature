Feature: The shop on a phone

  A phone has no room for the tabs across the top of the page: they fold behind a Menu button, which opens on them.
  A computer shows them as they are.

  Scenario: On a phone, the tabs fold behind a Menu button
    Given the visitor browses on a phone
    When a visitor opens the home page
    Then the tabs are folded behind the Menu button

  Scenario: On a phone, the menu opens on the tabs
    Given the visitor browses on a phone
    When a visitor opens the home page
    And the visitor opens the menu
    Then the menu offers the "Catalog" tab
    And the menu offers the "Sign in" tab

  Scenario: On a computer, the tabs are shown as they are
    When a visitor opens the home page
    Then the tabs are shown, without a Menu button
