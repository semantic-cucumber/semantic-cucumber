Feature: The suite before its migration

  Plain definitions, which read the database and call the service themselves. Each scenario guards a case of
  migration: it plays the step the case migrates and must pass before and after.

  @guards:migrate-same-text
  Scenario: an item posted is stored
    When I post the item "i-1" named "Lamp"
    Then the item "i-1" called "Lamp" is stored

  @guards:migrate-other-values
  Scenario: an entry written is in the journal
    When I write "closed" in the journal
    Then the journal holds "closed"

  @guards:migrate-regex-quotes
  Scenario: an item posted is kept under its name
    When I post the item "i-2" named "Chair"
    Then the store keeps "i-2" as "Chair"

  @guards:migrate-world-reader
  Scenario: an item posted is returned
    When I post the item "i-1" named "Lamp"
    Then the bench returns the item "i-1"

  @guards:migrate-given-world
  Scenario: an item known is recalled
    Given the item "i-1" named "Lamp" is known
    Then I recall the item "i-1"
