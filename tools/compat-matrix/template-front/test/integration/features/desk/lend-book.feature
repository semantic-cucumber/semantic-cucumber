Feature: Lend a book at the desk

  A visitor types a title and lends it: the desk lists the loan. The page lives in the browser
  alone, served by a small server, and the report replays each scenario.

  Scenario: A book lent is listed
    When a visitor opens the desk
    And the visitor lends "Dune"
    Then the desk lists a loan of "Dune"

  Scenario: Each book lent is listed
    When a visitor opens the desk
    And the visitor lends "Dune"
    And the visitor lends "Hyperion"
    Then the desk lists a loan of "Dune"
    And the desk lists a loan of "Hyperion"

  Scenario: A loan without a title lends nothing
    When a visitor opens the desk
    And the visitor lends ""
    Then the desk lists no loan
