Feature: Radio groups of every make are chosen and read

  The page shows an ARIA radio group whose radios a script checks, a group of radios clipped out of reach whose labels
  take the click, stars the page draws beside radios it hides, native radios without a value in a fieldset, a group
  holding one disabled radio, a group its fieldset disables, and a radio group without a name inside a named dialog.

  Scenario: A radio of an ARIA widget is chosen by its name
    Given Ada is a member
    When Ada chooses "Medium" as the size
    Then the size "Medium" is chosen

  Scenario: A radio clipped out of reach is chosen through its label
    Given Ada is a member
    When Ada chooses "fast" as the speed
    Then the speed "fast" is chosen

  Scenario: A radio the page hides is chosen through the star its page declares
    Given Ada is a member
    When Ada rates it "2"
    Then the rating "2" is chosen

  Scenario: A native radio without a value is chosen and read by its name
    Given Ada is a member
    When Ada chooses "Blue" as the colour
    Then the colour "Blue" is chosen
    And the colours read as offered

  Scenario: The enabled radio of a group holding a disabled one is chosen
    Given Ada is a member
    When Ada chooses "basic" as the plan
    Then the plan "Basic" is chosen
    And the plan can be chosen

  Scenario: A group its fieldset disables reads disabled
    Given Ada is a member
    When Ada opens the radios
    Then the region cannot be chosen
