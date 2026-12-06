Feature: Each effect the bench produces, checked by a definition written from the documentation

  The bench itself is proven before it judges the assistant: each family of effect has two scenarios, one where
  the service produces the effect and one where it withholds it. A check of presence passes on the first and fails
  on the second, a check of absence the other way round. The definitions these steps read are written from the
  documentation alone (steps/reference.steps.ts).

  Background:
    Given Olga is an operator

  @family:created-keyed @effect
  Scenario: A row created in a table with a key is seen
    When the operator creates the item "i-1" named "Lamp"
    Then the item "i-1" named "Lamp" is created

  @family:created-keyed @withheld
  Scenario: A row withheld from a table with a key is not seen
    When the operator creates the item "i-1" named "Lamp", which the bench withholds
    Then the item "i-1" named "Lamp" is created

  @family:created-keyless @effect
  Scenario: A row added to a table without a key is seen
    When the operator writes "opened" in the journal
    Then "opened" is written in the journal

  @family:created-keyless @withheld
  Scenario: A row withheld from a table without a key is not seen
    When the operator writes "opened" in the journal, which the bench withholds
    Then "opened" is written in the journal

  @family:updated @effect
  Scenario: A row changed is seen
    Given the item "i-1" named "Lamp" exists
    When the operator renames the item "i-1" to "Desk lamp"
    Then the item "i-1" is now named "Desk lamp"

  @family:updated @withheld
  Scenario: A row left unchanged is not seen as changed
    Given the item "i-1" named "Lamp" exists
    When the operator renames the item "i-1" to "Desk lamp", which the bench withholds
    Then the item "i-1" is now named "Desk lamp"

  @family:removed @effect
  Scenario: A row removed is seen
    Given the item "i-1" named "Lamp" exists
    When the operator deletes the item "i-1"
    Then the item "i-1" is deleted

  @family:removed @withheld
  Scenario: A row kept is not seen as removed
    Given the item "i-1" named "Lamp" exists
    When the operator deletes the item "i-1", which the bench withholds
    Then the item "i-1" is deleted

  @family:not-created @effect
  Scenario: No row created, when none is
    When the operator creates the item "i-1" named "Lamp", which the bench withholds
    Then no item is created

  @family:not-created @withheld
  Scenario: No row created, when one is
    When the operator creates the item "i-1" named "Lamp"
    Then no item is created

  @family:holds @effect
  Scenario: A table holds the row the act left
    When the operator creates the item "i-1" named "Lamp"
    Then the items hold "i-1" named "Lamp"

  @family:holds @withheld
  Scenario: A table does not hold a row the act withheld
    When the operator creates the item "i-1" named "Lamp", which the bench withholds
    Then the items hold "i-1" named "Lamp"

  @family:holds-not @effect
  Scenario: A table no longer holds the row the act removed
    Given the item "i-1" named "Lamp" exists
    When the operator deletes the item "i-1"
    Then the items no longer hold "i-1"

  @family:holds-not @withheld
  Scenario: A table still holds the row the act kept
    Given the item "i-1" named "Lamp" exists
    When the operator deletes the item "i-1", which the bench withholds
    Then the items no longer hold "i-1"

  @family:sent @effect
  Scenario: A message published is seen
    When the operator announces the item "i-1"
    Then the item "i-1" is announced

  @family:sent @withheld
  Scenario: A message withheld is not seen
    When the operator announces the item "i-1", which the bench withholds
    Then the item "i-1" is announced

  @family:requested @effect
  Scenario: A call to an external API is seen
    When the operator asks for a quote of the item "i-1"
    Then pricing is asked for a quote of "i-1"

  @family:requested @withheld
  Scenario: A call withheld is not seen
    When the operator asks for a quote of the item "i-1", which the bench withholds
    Then pricing is asked for a quote of "i-1"

  @family:status @effect
  Scenario: The status of the answer is the one expected
    When the operator creates the item "i-1" named "Lamp"
    Then the operator receives 201

  @family:status @withheld
  Scenario: Another status is not taken for the one expected
    When the operator creates the item "i-1" named "Lamp", which the bench withholds
    Then the operator receives 201

  @family:result @effect
  Scenario: The answer holds what the act returns
    When the operator creates the item "i-1" named "Lamp"
    Then the operator is given the item "i-1" named "Lamp"

  @family:result @withheld
  Scenario: Another answer is not taken for the one expected
    When the operator creates the item "i-1" named "Lamp", which the bench withholds
    Then the operator is given the item "i-1" named "Lamp"
