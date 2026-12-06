Feature: An action counts for the page or the frame whose scope holds it nearest

  The club shows its sign-out button around its tabs. The tab of the events shows two dialogs and a cookie banner
  rendered apart from every page. The header opens a menu rendered apart too. The letters list stands beside the
  letter shown.

  Scenario: A member goes through the tabs of the club
    Given Ada is a member
    When Ada signs out from the tab of the events and opens her profile
    Then the club shows the profile

  Scenario: A member answers a letter shown beside the list of the letters
    Given Ada is a member
    When Ada answers the first letter
    Then the letter shown is the first one

  Scenario: A member opens a locker after seeing each box, then the storage and the depot showing two boxes together
    Given Ada is a member
    When Ada opens a locker after seeing each box, then goes through the storage to the depot
    Then the depot thanks the member
