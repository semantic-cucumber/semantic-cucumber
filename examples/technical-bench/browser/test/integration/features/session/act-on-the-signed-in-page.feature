Feature: A member who signed in acts at once on the page the sign-in left

  The sign-in leaves the member on the page of the session, and the When clicks there without opening a page. The
  replay passes the gestures of the sign-in, and shows the act on the page it was played on.

  Scenario: The first gesture after the sign-in is a click on the page it left
    Given Ada is a member
    When Ada asks who is signed in on the page she is on
    Then the page says "Ada"
