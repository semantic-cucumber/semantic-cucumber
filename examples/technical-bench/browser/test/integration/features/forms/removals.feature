Feature: Buttons of one name on every row

  Each row of the list shows a button « Remove », only the last one enabled.

  Scenario: Rows that each show a button of one name are shown
    Given Ada is a member
    When Ada opens the rows
    Then the rows are shown

  Scenario: Rows that each show a button of one name are counted
    Given Ada is a member
    When Ada opens the rows
    Then 3 rows are shown
