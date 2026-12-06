Feature: A password is never read in clear unless the page shows it

  The sign-in form posts the user name and the password, and offers to show the password in clear.

  Scenario: A password typed is read masked and the member is welcomed
    Given Ada is a member
    When Ada signs in with her password
    Then the page welcomes "Ada"
    And the password reads masked

  Scenario: A password the page shows in clear is read in clear
    Given Ada is a member
    When Ada types her password and shows it
    Then the password reads as typed
