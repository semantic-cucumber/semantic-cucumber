Feature: A member who signs in through a page before the act is measured from the page its use case opened

  The member signs in on a page of their own at the first gesture of the use case, which then opens another page. The
  screen the When changed is the one its use case opened: a notice shown there before the save, and gone after it,
  disappears, though the sign-in page never showed it.

  Scenario: What the use case's page showed before the save is gone after it
    Given Ada is a member
    When Ada saves her notes through the page
    Then the notes are no longer said unsaved
    And a toast reads "Saved"
