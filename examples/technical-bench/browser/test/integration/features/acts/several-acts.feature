Feature: A scenario that plays a use case, then gestures beside it, plays several acts

  The report sets such a scenario apart, under no use case: its gestures would otherwise count for the use case they
  follow. The bench keeps one on purpose, so that the group the report shows it in is checked.

  Scenario: Saving the notes through the use case, then again by hand, plays two acts
    Given Ada is a member
    When Ada saves her notes through the page
    And Ada saves her notes on a slow page
    Then a toast reads "Saved"
