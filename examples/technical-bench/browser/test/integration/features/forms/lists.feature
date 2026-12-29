Feature: Native lists are chosen and read

  The page shows a list of which several options can be chosen, two of them already selected, and a list of one choice.

  Scenario: The selection of a list of several becomes exactly the options chosen
    Given Ada is a member
    When Ada chooses cheese and ham as toppings
    Then the toppings are cheese and ham

  Scenario: A list a locator names is chosen without a page declaring it
    Given Ada is a member
    When Ada asks for the "Express" delivery
    Then the delivery "Express" is chosen
