Feature: A member refused on the page the sign-in left

  The member asks, on the page of the session, for a button the page shows to nobody. The refusal concerns that
  button, met after the page opened: the page is no page refused, whether the sign-in left it or the When opened it.

  Scenario: A member is refused the admin tools on the page the sign-in left
    Given Ada is a member
    When Ada asks who is signed in, then for the admin tools, on the page she is on
    Then the admin tools are refused

  Scenario: A member who opened the page of the session is refused the admin tools on it
    Given Ada is a member
    When Ada opens the page of the session, asks who is signed in, then for the admin tools
    Then the admin tools are refused

  Scenario: A member refused the admin tools is still named by the page
    Given Ada is a member
    When Ada opens the page of the session, asks who is signed in, then for the admin tools
    Then the page still names the member
    And the admin tools are refused

  Scenario: A refusal reads who the page still names
    Given Ada is a member
    When Ada opens the page of the session, asks who is signed in, then for the admin tools
    Then the refusal leaves the page naming "Ada"
    And the admin tools are refused
