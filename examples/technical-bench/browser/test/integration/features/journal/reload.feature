Feature: A page journal keeps listening after the application reloads the document

  A classic form, or the return from an identity provider, replaces the whole document without the library
  navigating. What the page shows afterwards must still be seen.

  Scenario: A toast shown after a save that reloads the page is seen
    Given Ada is a member
    When Ada saves her notes
    Then a toast reads "Saved"

  Scenario: A gesture waits for a button the page shows late
    Given Ada is a member
    When Ada saves her notes on a slow page
    Then a toast reads "Saved"

  Scenario: A save refused is told by the toast that would tell a success
    Given Ada is a member
    When Ada saves her notes in a full notebook
    Then the save is refused, saying "The notebook is full"
