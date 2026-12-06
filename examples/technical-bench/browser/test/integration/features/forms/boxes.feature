Feature: Checkboxes and switches are ticked and read

  Scenario: A native checkbox is ticked
    Given Ada is a member
    When Ada subscribes to the newsletter
    Then the newsletter is ticked

  Scenario: A native checkbox ticked by the page is unticked
    Given Ada is a member
    When Ada asks not to be remembered
    Then remember me is unticked

  Scenario: Switches named by aria-labelledby are turned on and off
    Given Ada is a member
    When Ada turns the dark mode on and the sound off
    Then the dark mode is on
    And the sound is off

  Scenario: A checkbox hidden behind its styled label is ticked
    Given Ada is a member
    When Ada accepts the terms
    Then the terms are accepted

  Scenario: A switch whose box is hidden is turned on through the track its page declares
    Given Ada is a member
    When Ada turns the alerts on
    Then the alerts are on

  Scenario: A switch already on stays on, its track not clicked
    Given Ada is a member
    When Ada turns the digest on
    Then the digest is on

  Scenario: A switch whose box is hidden is turned off through the track its page declares
    Given Ada is a member
    When Ada turns the digest off
    Then the digest is off
