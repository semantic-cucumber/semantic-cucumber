Feature: The capture tells of a screen more than its actions

  A page whose scope names an element the screen does not hold. A notice clicked beside its only button, a frame the
  size of its button, a label around its box. A list longer than the inventory keeps. A web component whose buttons
  stand in a shadow root.

  Scenario: A member opens a page whose scope names no element of the screen
    Given Ada is a member
    When Ada opens the notes
    Then the notes are shown

  Scenario: A member clicks a notice beside its button, the frame of a button and the label of a box
    Given Ada is a member
    When Ada clicks the notice, the frame of the save button and the label of the box
    Then the drafts are shown

  Scenario: A member opens a list longer than the inventory keeps
    Given Ada is a member
    When Ada opens the crowd
    Then the crowd is shown

  Scenario: A member rates the shop through a web component
    Given Ada is a member
    When Ada rates the shop five
    Then the shop is rated five
