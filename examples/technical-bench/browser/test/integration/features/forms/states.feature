Feature: Controls are disabled by the rules of HTML and ARIA

  A button disabled by its attribute, one by aria-disabled, one whose disabled attribute reads "false", a link
  marked aria-disabled, an element of role button carrying a disabled attribute, a button in the first legend of a
  disabled fieldset beside one outside it, a field in a disabled fieldset nested in an enabled one, a toolbar marked
  aria-disabled holding a group that says false, and a group marked aria-disabled in capitals.

  Scenario: A button disabled by its attribute reads disabled
    Given Ada is a member
    When Ada opens the controls
    Then sending is not offered

  Scenario: A button marked aria-disabled reads disabled
    Given Ada is a member
    When Ada opens the controls
    Then publishing is not offered

  Scenario: A button whose disabled attribute reads false is disabled all the same
    Given Ada is a member
    When Ada opens the controls
    Then resetting is not offered

  Scenario: A link marked aria-disabled reads disabled
    Given Ada is a member
    When Ada opens the controls
    Then exporting is not offered

  Scenario: An element of role button is not disabled by a disabled attribute
    Given Ada is a member
    When Ada opens the controls
    Then archiving is offered

  Scenario: A button in the first legend of a disabled fieldset stays enabled
    Given Ada is a member
    When Ada opens the controls
    Then help is offered

  Scenario: A button of a disabled fieldset outside its legend reads disabled
    Given Ada is a member
    When Ada opens the controls
    Then applying is not offered

  Scenario: A field in a disabled fieldset nested in an enabled one reads disabled
    Given Ada is a member
    When Ada opens the controls
    Then the code cannot be typed

  Scenario: A button in a toolbar marked aria-disabled reads disabled
    Given Ada is a member
    When Ada opens the controls
    Then renaming is not offered

  Scenario: A button in a group that says aria-disabled false inside a disabled toolbar stays enabled
    Given Ada is a member
    When Ada opens the controls
    Then duplicating is offered

  Scenario: A button in a group marked aria-disabled in capitals reads disabled
    Given Ada is a member
    When Ada opens the controls
    Then sharing is not offered
