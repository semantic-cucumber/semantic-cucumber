Feature: The actions of the frame are those its scope holds

  The menu of the shop is on every screen, in the header. Each declared page asks for an e-mail, each in its own
  content. The footer holds a help link, also shown on a screen no page declares.

  Scenario: A visitor leaves an e-mail and subscribes to the newsletter
    Given Ada is a member
    When Ada leaves an e-mail and subscribes to the newsletter
    Then the shop thanks the subscriber
